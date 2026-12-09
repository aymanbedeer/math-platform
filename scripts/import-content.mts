// Imports ready-made content packs (units, lessons and their PDFs) from
// content-import/<pack>/pack.json during the deploy build. A unit whose title
// already exists in the same grade is skipped, so re-running a build never
// duplicates content, and a teacher's later edits or deletions are left alone
// as long as the unit keeps its title. Errors are logged and never fail the build.
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import fs from "node:fs";
import path from "node:path";
import * as schema from "../src/db/schema";
import { newKey, putFile } from "../src/lib/storage";

type Pack = {
  id: string;
  grades: { gradeName: string; units: { title: string; lessons: { title: string; description: string; videos?: { title: string; youtubeId: string }[]; files: { title: string; file: string }[]; quiz?: string }[] }[] }[];
};

/** A lesson quiz file: multiple-choice questions, `answer` is the index of the correct option. */
type Quiz = { title?: string; instructions?: string; questions: { q: string; options: string[]; answer: number }[] };

// Math inside $...$ (and any option with no Arabic letters) is wrapped in a left-to-right
// isolate, so expressions like f(x) = 2x + 3 keep their order inside right-to-left Arabic text.
const LRI = "\u2066", PDI = "\u2069";
const mathText = (s: string) => s.replace(/\$([^$]+)\$/g, (_, m) => LRI + m + PDI);
const mathOption = (s: string) => (/[\u0600-\u06FF]/.test(s) ? mathText(s) : LRI + s.replace(/\$/g, "") + PDI);
const QUIZ_DUE = new Date("2030-12-31T20:00:00Z"); // quizzes have no real deadline; the date is never shown to students

const root = path.join(process.cwd(), "content-import");
const client = postgres(process.env.DATABASE_URL!, { max: 1 });
const db = drizzle(client, { schema });

try {
  const dirs = fs.existsSync(root) ? fs.readdirSync(root).filter((d) => fs.existsSync(path.join(root, d, "pack.json"))) : [];
  const grades = await db.select().from(schema.grades);
  for (const dir of dirs) {
    const pack: Pack = JSON.parse(fs.readFileSync(path.join(root, dir, "pack.json"), "utf8"));
    for (const g of pack.grades) {
      const grade = grades.find((x) => x.name.trim() === g.gradeName);
      if (!grade) { console.log(`[content] ${pack.id}: grade "${g.gradeName}" not found, skipped`); continue; }
      for (const u of g.units) {
        const [exists] = await db.select({ id: schema.units.id }).from(schema.units)
          .where(and(eq(schema.units.grade, grade.id), eq(schema.units.title, u.title)));
        if (exists) { console.log(`[content] ${g.gradeName} / ${u.title}: already there`); continue; }
        const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${schema.units.position}), 0)` })
          .from(schema.units).where(eq(schema.units.grade, grade.id));
        const [unit] = await db.insert(schema.units).values({ grade: grade.id, title: u.title, position: Number(max) + 1 }).returning();
        let files = 0;
        for (const [li, l] of u.lessons.entries()) {
          const [lesson] = await db.insert(schema.lessons).values({
            unitId: unit.id, title: l.title, description: l.description, status: "published", position: li + 1, publishedAt: new Date(),
          }).returning();
          const videos = l.videos ?? [];
          for (const [vi, v] of videos.entries()) {
            await db.insert(schema.lessonFiles).values({ lessonId: lesson.id, kind: "video", title: v.title, url: v.youtubeId, position: vi + 1 });
          }
          for (const [fi, f] of l.files.entries()) {
            const buf = fs.readFileSync(path.join(root, dir, f.file));
            const key = newKey("pdf");
            await putFile(key, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "application/pdf");
            await db.insert(schema.lessonFiles).values({ lessonId: lesson.id, kind: "pdf", title: f.title, storageKey: key, position: videos.length + fi + 1 });
            files++;
          }
        }
        console.log(`[content] ${g.gradeName} / ${u.title}: added ${u.lessons.length} lessons, ${files} files`);
      }
    }
  }
  // Lesson quizzes: a second pass, so a quiz is added even when its lesson came from an earlier deploy.
  // A lesson that already has a quiz is left alone (the teacher may have edited it).
  for (const dir of dirs) {
    const pack: Pack = JSON.parse(fs.readFileSync(path.join(root, dir, "pack.json"), "utf8"));
    let added = 0;
    for (const g of pack.grades) {
      const grade = grades.find((x) => x.name.trim() === g.gradeName);
      if (!grade) continue;
      for (const u of g.units) {
        for (const l of u.lessons) {
          if (!l.quiz) continue;
          const [lesson] = await db.select({ id: schema.lessons.id }).from(schema.lessons)
            .innerJoin(schema.units, eq(schema.units.id, schema.lessons.unitId))
            .where(and(eq(schema.units.grade, grade.id), eq(schema.units.title, u.title), eq(schema.lessons.title, l.title)));
          if (!lesson) continue;
          const [has] = await db.select({ id: schema.tasks.id }).from(schema.tasks).where(eq(schema.tasks.lessonId, lesson.id));
          if (has) continue;
          const quiz: Quiz = JSON.parse(fs.readFileSync(path.join(root, dir, l.quiz), "utf8"));
          await db.transaction(async (tx) => {
            const [task] = await tx.insert(schema.tasks).values({
              gradeId: grade.id, lessonId: lesson.id, title: quiz.title ?? (l.files.length ? `اختبار قصير: ${l.title}` : `الاختبار الشامل: ${u.title}`),
              instructions: quiz.instructions ?? "اختر الإجابة الصحيحة لكل سؤال. تظهر لك الإجابات الصحيحة بعد التسليم مباشرة.",
              dueAt: QUIZ_DUE, allowLate: false, published: true, showAnswers: true,
            }).returning();
            await tx.insert(schema.taskQuestions).values(quiz.questions.map((q, i) => ({
              taskId: task.id, position: i + 1, kind: "single" as const, prompt: mathText(q.q),
              options: q.options.map(mathOption), correct: [q.answer], points: 1,
            })));
          });
          added++;
        }
      }
    }
    if (added) console.log(`[content] ${pack.id}: added ${added} lesson quizzes`);
  }
} catch (e) {
  console.error("[content] import failed (build continues):", e);
} finally {
  await client.end();
}
