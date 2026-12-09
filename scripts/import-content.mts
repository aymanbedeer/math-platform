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
  grades: { gradeName: string; units: { title: string; lessons: { title: string; description: string; videos?: { title: string; youtubeId: string }[]; files: { title: string; file: string }[] }[] }[] }[];
};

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
} catch (e) {
  console.error("[content] import failed (build continues):", e);
} finally {
  await client.end();
}
