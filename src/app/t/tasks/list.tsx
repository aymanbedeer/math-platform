import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getI18n } from "@/i18n/server";
import { gradeMap, groupMap } from "@/lib/grades";

// Task list for one grade, shown as the "Tasks" tab of the Content page.
export async function TaskList({ grade }: { grade: number }) {
  const { t, dateTime } = await getI18n();
  const [gradeLabel, groups, rows] = await Promise.all([gradeMap(), groupMap(), db.select({
    task: schema.tasks,
    questions: sql<number>`(select count(*) from task_questions q where q.task_id = "tasks"."id")`,
    submitted: sql<number>`(select count(*) from task_submissions s where s.task_id = "tasks"."id")`,
    toMark: sql<number>`(select count(*) from task_submissions s where s.task_id = "tasks"."id" and not s.graded)`,
    students: sql<number>`(select count(*) from users u where u.role = 'student' and u.grade = "tasks"."grade_id" and ("tasks"."group_id" is null or u.group_id = "tasks"."group_id"))`,
  }).from(schema.tasks).where(eq(schema.tasks.gradeId, grade)).orderBy(desc(schema.tasks.dueAt))]);
  const now = new Date();
  // Lesson quizzes come after the ordinary tasks, in lesson order.
  const plain = rows.filter((r) => r.task.lessonId == null);
  const quizzes = rows.filter((r) => r.task.lessonId != null).sort((a, b) => a.task.id - b.task.id);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <p className="muted flex-1">{t("أنشئ مهمة لصف أو مجموعة بموعد تسليم، بأي نوع من الأسئلة: اختيار من متعدد، صح وخطأ، إجابة قصيرة، مقالي، أو رفع ملف للواجب.")}</p>
        <Link href="/t/tasks/new" className="btn-primary">{t("+ مهمة جديدة")}</Link>
      </div>
      <div className="space-y-3">
        {[...plain, ...quizzes].map(({ task, questions, submitted, toMark, students }, i, list) => (<div key={task.id} className="space-y-3">
          {task.lessonId != null && list[i - 1]?.task.lessonId == null && <h2 className="pt-2 font-bold">{t("اختبارات الدروس")} <span className="muted">({quizzes.length})</span></h2>}
          <Link href={`/t/tasks/${task.id}`} className="card block space-y-1 hover:border-blue-300">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex-1 font-bold text-blue-900">{task.title}</span>
              {task.lessonId != null && <span className="badge bg-blue-100 text-blue-800">{t("اختبار الدرس")}</span>}
              {!task.published && <span className="badge bg-slate-200 text-slate-700">{t("مسودة")}</span>}
              {task.published && task.lessonId == null && task.dueAt > now && <span className="badge bg-emerald-100 text-emerald-800">{t("مفتوحة")}</span>}
              {task.published && task.dueAt <= now && <span className="badge bg-slate-100 text-slate-600">{t("انتهى الموعد")}</span>}
              {Number(toMark) > 0 && <span className="badge bg-amber-100 text-amber-800">{t("{n} تحتاج تصحيح", { n: Number(toMark) })}</span>}
            </div>
            <div className="muted text-sm">
              {t(gradeLabel[task.gradeId] ?? "—")}{task.groupId && groups.get(task.groupId) ? ` · ${t("مجموعة")} ${groups.get(task.groupId)!.name}` : ""}
              {task.lessonId == null && <>{" · "}{t("التسليم:")} {dateTime(task.dueAt)}</>} · {t("{n} سؤال", { n: Number(questions) })} · {t("سلّم {a} من {b}", { a: Number(submitted), b: Number(students) })}
            </div>
          </Link>
        </div>))}
        {!rows.length && <p className="card text-center text-slate-500">{t("لا توجد مهام بعد")}</p>}
      </div>
    </>
  );
}
