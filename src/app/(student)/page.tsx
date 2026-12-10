import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCurrent, requireStudent } from "@/lib/auth";
import { studentCatalog } from "@/lib/content";
import { daysLeft } from "@/lib/subscription";
import { gradeMap } from "@/lib/grades";
import { Notice, whatsappLink } from "@/components/ui";
import Avatar from "@/components/avatar";
import { getI18n, getLang } from "@/i18n/server";
import { submissionsByStudent, taskState, tasksForStudent } from "@/lib/tasks";
import { lessonTitleClass } from "@/lib/lesson-style";
import { tipOfTheDay } from "@/lib/math-tips";

const TZ = process.env.APP_TIMEZONE || "Africa/Cairo";
const DAY = 86_400_000;

export default async function Home() {
  const { t, date } = await getI18n();
  const lang = await getLang();
  const [gradeLabel, cur] = await Promise.all([gradeMap(), getCurrent()]);
  if (!cur) redirect("/login");
  if (cur.user.role === "teacher") redirect("/t");
  const { user, status, settings: s, canViewPaid } = await requireStudent();
  const newsQuery = () => db.select().from(schema.announcements)
    .where(and(eq(schema.announcements.active, true), or(
      isNull(schema.announcements.grade), // old announcements to everyone
      and(
        eq(schema.announcements.grade, user.grade ?? 0),
        or(isNull(schema.announcements.groupId), eq(schema.announcements.groupId, user.groupId ?? 0)),
      ),
    )))
    .orderBy(desc(schema.announcements.createdAt)).limit(3);
  const tasksQuery = async () => {
    const tasks = await tasksForStudent(user);
    const subs = await submissionsByStudent(user.id, tasks.map((x) => x.id));
    // Full marks of each task the student answered, to show scores as percentages.
    const ids = [...subs.keys()];
    const totals = ids.length
      ? await db.select({ taskId: schema.taskQuestions.taskId, total: sql<number>`coalesce(sum(${schema.taskQuestions.points}), 0)::int` })
        .from(schema.taskQuestions).where(inArray(schema.taskQuestions.taskId, ids)).groupBy(schema.taskQuestions.taskId)
      : [];
    return { tasks, subs, totals: new Map(totals.map((r) => [r.taskId, Number(r.total)])) };
  };
  const viewsQuery = () => db.select({ lessonId: schema.lessonViews.lessonId }).from(schema.lessonViews)
    .where(eq(schema.lessonViews.studentId, user.id)).orderBy(desc(schema.lessonViews.lastViewedAt)).limit(10);
  // All in parallel: each query is a round trip to the database.
  const [{ lessons, units, done }, news, { tasks: allTasks, subs, totals }, views] = await Promise.all([
    studentCatalog(user, canViewPaid),
    canViewPaid ? newsQuery() : Promise.resolve([]),
    canViewPaid ? tasksQuery() : Promise.resolve({ tasks: [], subs: new Map<number, schema.TaskSubmissionRow>(), totals: new Map<number, number>() }),
    canViewPaid ? viewsQuery() : Promise.resolve([]),
  ]);

  if (!canViewPaid) return <Locked name={user.fullName} whatsapp={s.whatsapp} teacher={s.teacherName} lessons={lessons} />;

  const now = new Date();
  const left = daysLeft(user.expiresAt);
  const firstName = user.fullName.trim().split(/\s+/)[0];
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(now));
  const greeting = hour < 12 ? t("صباح الخير") : t("مساء الخير");

  // Lessons in course order (unit by unit), so "continue" always points to the next step.
  const unitOrder = new Map(units.map((u, i) => [u.id, i]));
  const ordered = [...lessons].sort((a, b) => (unitOrder.get(a.unitId) ?? 0) - (unitOrder.get(b.unitId) ?? 0) || a.position - b.position || a.id - b.id);
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const unitTitle = new Map(units.map((u) => [u.id, u.title]));
  const doneCount = lessons.filter((l) => done.has(l.id)).length;
  const pct = lessons.length ? Math.round((doneCount / lessons.length) * 100) : 0;
  const lastViewed = views.map((v) => lessonById.get(v.lessonId)).find((l) => l && !done.has(l.id));
  const next = lastViewed ?? ordered.find((l) => !done.has(l.id));
  const resumed = !!lastViewed;

  // Tasks and quizzes
  const pctOf = (taskId: number) => {
    const sub = subs.get(taskId), total = totals.get(taskId) ?? 0;
    return sub?.graded && total > 0 ? Math.round((sub.score / total) * 100) : null;
  };
  const dueTasks = allTasks.filter((x) => !x.isQuiz && ["open", "late_open"].includes(taskState(x, subs.get(x.id), now))).slice(0, 3);
  const quizzes = allTasks.filter((x) => x.isQuiz);
  const quizzesDone = quizzes.filter((x) => subs.has(x.id)).length;
  const scored = allTasks.map((x) => pctOf(x.id)).filter((n): n is number => n !== null);
  const avg = scored.length ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : null;
  const quizByLesson = new Map(quizzes.filter((x) => x.lessonId != null).map((x) => [x.lessonId!, x]));
  const waitingQuizzes = ordered.filter((l) => done.has(l.id) && quizByLesson.has(l.id) && !subs.has(quizByLesson.get(l.id)!.id))
    .slice(0, 3).map((l) => ({ lesson: l, quiz: quizByLesson.get(l.id)! }));
  const taskById = new Map(allTasks.map((x) => [x.id, x]));
  const results = [...subs.values()].filter((r) => r.graded && taskById.has(r.taskId) && pctOf(r.taskId) !== null)
    .sort((a, b) => (b.gradedAt ?? b.submittedAt).getTime() - (a.gradedAt ?? a.submittedAt).getTime()).slice(0, 4);

  // Progress per unit
  const unitRows = units.map((u) => {
    const ls = lessons.filter((l) => l.unitId === u.id);
    const qs = ls.map((l) => quizByLesson.get(l.id)).filter((x) => x != null);
    const exam = quizzes.find((x) => x.lessonId == null && x.title === `الاختبار الشامل: ${u.title}`);
    return {
      id: u.id, title: u.title, total: ls.length, done: ls.filter((l) => done.has(l.id)).length,
      quizTotal: qs.length, quizDone: qs.filter((x) => subs.has(x.id)).length,
      exam, examPct: exam ? pctOf(exam.id) : null, examDone: exam ? subs.has(exam.id) : false,
    };
  });
  const latest = [...lessons].sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0)).slice(0, 3);
  const tip = tipOfTheDay(now)[lang === "en" ? "en" : "ar"];

  const dueLabel = (d: Date) => {
    const n = Math.ceil((d.getTime() - now.getTime()) / DAY);
    if (n < 0) return { text: t("متأخرة"), cls: "bg-rose-100 text-rose-800" };
    if (n <= 1) return { text: t("آخر موعد اليوم"), cls: "bg-rose-100 text-rose-800" };
    return { text: n === 2 ? t("باقي يومان") : t("باقي {n} يوم", { n }), cls: n <= 3 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700" };
  };
  const scoreCls = (p: number) => p >= 85 ? "bg-emerald-100 text-emerald-800" : p >= 65 ? "bg-blue-100 text-blue-800" : p >= 50 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800";

  return (
    <>
      {/* Hero: greeting, grade, subscription and overall progress */}
      <section className="home-hero relative overflow-hidden rounded-3xl p-5 text-white shadow-lg md:p-7">
        <div aria-hidden="true" className="home-eqs pointer-events-none absolute inset-0 select-none">
          <span style={{ top: "8%", insetInlineEnd: "4%" }}>∫ f(x) dx</span>
          <span style={{ bottom: "10%", insetInlineEnd: "30%" }}>lim<sub>x→a</sub></span>
          <span style={{ top: "42%", insetInlineEnd: "58%" }}>eˣ</span>
        </div>
        <div className="relative flex items-center gap-4">
          <Link href="/account#photo" className="shrink-0 rounded-full ring-4 ring-white/25"><Avatar user={user} className="h-14 w-14 text-xl md:h-16 md:w-16" /></Link>
          <div className="min-w-0 flex-1">
            <div className="text-sm text-blue-100">{greeting} {hour < 12 ? "☀️" : "🌙"}</div>
            <h1 className="truncate text-2xl font-bold md:text-3xl">{firstName}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-blue-100 md:text-sm">
              <span className="rounded-full bg-white/15 px-2 py-0.5 font-semibold text-white">{t(gradeLabel[user.grade ?? 0] ?? "—")}</span>
              <span>{status === "grace" ? t("فترة سماح") : user.exempt ? t("معفى من الدفع") : t("الاشتراك فعّال حتى {date}", { date: date(user.expiresAt) })}</span>
            </div>
          </div>
          <Ring pct={pct} label={t("تقدّمك")} />
        </div>
        {next && (
          <Link href={`/lessons/${next.id}`} className="relative mt-5 flex items-center gap-3 rounded-2xl bg-white p-3 text-slate-900 shadow-md transition hover:bg-blue-50">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-xl text-blue-950">▶</span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-amber-700">{resumed ? t("تابع من حيث توقفت") : t("درسك التالي")}</span>
              <span className={`block truncate font-bold ${lessonTitleClass(next.title)}`}>{next.title}</span>
              <span className="block truncate text-xs text-slate-500">{unitTitle.get(next.unitId)}</span>
            </span>
            <span className="hidden rounded-xl bg-blue-800 px-4 py-2 text-sm font-semibold text-white sm:inline">{t("ابدأ")}</span>
          </Link>
        )}
        {!next && lessons.length > 0 && (
          <div className="relative mt-5 rounded-2xl bg-white/15 p-3 text-center font-semibold">{t("🎉 أحسنت! أنهيت كل الدروس المتاحة.")}</div>
        )}
      </section>

      {user.mustChangePassword && (
        <Notice kind="info">{t("أنت تستخدم كلمة مرور مؤقتة.")} <Link href="/account" className="font-semibold underline">{t("غيّرها من «حسابي»")}</Link>.</Notice>
      )}
      {status === "grace" && (
        <Notice kind="warn">{t("انتهى اشتراكك يوم {date}. أنت الآن في فترة سماح، جدّد قريبًا حتى لا يتوقف حسابك.", { date: date(user.expiresAt) })}</Notice>
      )}
      {status === "active" && !user.exempt && left !== null && left <= s.reminderDays && (
        <Notice kind="warn">{left === 0 ? t("ينتهي اشتراكك اليوم ({date}). تواصل مع الأستاذ للتجديد.", { date: date(user.expiresAt) }) : t("ينتهي اشتراكك بعد {n} يوم ({date}). تواصل مع الأستاذ للتجديد.", { n: left, date: date(user.expiresAt) })}</Notice>
      )}

      {/* Quick numbers */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile icon="📘" tone="blue" label={t("دروس أنهيتها")} value={`${doneCount}/${lessons.length}`} />
        <StatTile icon="✅" tone="green" label={t("اختبارات حللتها")} value={`${quizzesDone}/${quizzes.length}`} />
        <StatTile icon="⭐" tone="amber" label={t("متوسط درجاتك")} value={avg === null ? "—" : `${avg}%`} />
        <StatTile icon="✎" tone="rose" label={t("مهام مطلوبة")} value={String(dueTasks.length)} href="/tasks" />
      </section>

      {news.length > 0 && (
        <section className="space-y-2">
          <SectionTitle icon="📣">{t("إعلانات هامة")}</SectionTitle>
          {news.map((a) => (
            <div key={a.id} className="card border-s-4 border-blue-200 border-s-blue-700 bg-blue-50/60">
              <p className="whitespace-pre-line">{a.body}</p>
              <p className="mt-1 text-xs text-slate-500">{date(a.createdAt)}</p>
            </div>
          ))}
        </section>
      )}

      {dueTasks.length > 0 && (
        <section className="space-y-2">
          <SectionTitle icon="📝" href="/tasks" more={t("كل المهام")}>{t("مهام مطلوبة منك")}</SectionTitle>
          {dueTasks.map((x) => {
            const d = dueLabel(x.dueAt);
            return (
              <Link key={x.id} href={`/tasks/${x.id}`} className="card flex items-center gap-3 border-amber-200 bg-amber-50 hover:border-amber-400">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-200 text-lg">✎</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{x.title}</span>
                  <span className="muted block text-xs">{t("التسليم:")} {date(x.dueAt)}</span>
                </span>
                <span className={`badge ${d.cls}`}>{d.text}</span>
              </Link>
            );
          })}
        </section>
      )}

      {waitingQuizzes.length > 0 && (
        <section className="space-y-2">
          <SectionTitle icon="🧠" href="/tasks" more={t("كل الاختبارات")}>{t("اختبر نفسك")}</SectionTitle>
          <p className="muted -mt-1">{t("أنهيت هذه الدروس ولم تحل اختبارها القصير بعد.")}</p>
          {waitingQuizzes.map(({ lesson, quiz }) => (
            <Link key={quiz.id} href={`/tasks/${quiz.id}`} className="card flex items-center gap-3 hover:border-violet-300">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-lg">🧠</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{lesson.title}</span>
                <span className="block truncate text-xs text-slate-500">{unitTitle.get(lesson.unitId)}</span>
              </span>
              <span className="badge bg-violet-100 text-violet-800">{t("حل الاختبار")}</span>
            </Link>
          ))}
        </section>
      )}

      <div className="grid gap-5 md:grid-cols-5">
        {unitRows.length > 0 && (
          <section className={`space-y-2 ${results.length ? "md:col-span-3" : "md:col-span-5"}`}>
            <SectionTitle icon="📊" href="/lessons" more={t("كل الدروس")}>{t("تقدّمك في الوحدات")}</SectionTitle>
            <div className="card space-y-4">
              {unitRows.map((u) => {
                const p = u.total ? Math.round((u.done / u.total) * 100) : 0;
                return (
                  <div key={u.id}>
                    <div className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{u.title}</span>
                      <span className="text-xs font-bold text-blue-800">{p}%</span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${p === 100 ? "bg-emerald-500" : "bg-gradient-to-l from-blue-700 to-blue-500"}`} style={{ width: `${Math.max(p, p ? 4 : 0)}%` }} />
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>📘 {t("{a} من {b} دروس", { a: u.done, b: u.total })}</span>
                      {u.quizTotal > 0 && <span>🧠 {t("{a} من {b} اختبارات", { a: u.quizDone, b: u.quizTotal })}</span>}
                      {u.exam && (u.examDone
                        ? <span className="font-semibold text-emerald-700">🏆 {t("الاختبار الشامل")}{u.examPct !== null ? <>: <span dir="ltr">{u.examPct}%</span></> : " ✓"}</span>
                        : <Link href={`/tasks/${u.exam.id}`} className="font-semibold text-blue-800 underline">🏆 {t("الاختبار الشامل")}</Link>)}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {results.length > 0 && (
          <section className="space-y-2 md:col-span-2">
            <SectionTitle icon="🏅">{t("آخر نتائجك")}</SectionTitle>
            <div className="card divide-y divide-slate-100 p-0">
              {results.map((r) => {
                const p = pctOf(r.taskId)!;
                return (
                  <Link key={r.id} href={`/tasks/${r.taskId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{taskById.get(r.taskId)!.title}</span>
                    <span className={`badge ${scoreCls(p)}`}>{p}%</span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Tip of the day */}
      <section className="relative overflow-hidden rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-xl">💡</span>
          <div>
            <div className="text-sm font-bold text-amber-800">{t("معلومة اليوم")}</div>
            <p className="mt-1 leading-relaxed text-slate-800">{tip}</p>
          </div>
        </div>
      </section>

      <section className="space-y-2">
        <SectionTitle icon="🆕" href="/lessons" more={t("كل الدروس")}>{t("أحدث الدروس")}</SectionTitle>
        <div className="grid gap-2 md:grid-cols-3">
          {latest.map((l) => (
            <Link key={l.id} href={`/lessons/${l.id}`} className="card flex items-center gap-3 hover:border-blue-300 md:flex-col md:items-start">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-lg text-blue-800">▤</span>
              <div className="min-w-0 flex-1">
                <div className={`font-semibold leading-snug ${lessonTitleClass(l.title)}`}>{l.title}</div>
                <div className="mt-0.5 truncate text-xs text-slate-500">{unitTitle.get(l.unitId)}</div>
              </div>
              {done.has(l.id) && <span className="badge bg-emerald-100 text-emerald-800">{t("✓ أنهيته")}</span>}
            </Link>
          ))}
        </div>
        {!latest.length && <p className="muted">{t("لا توجد دروس بعد.")}</p>}
      </section>
    </>
  );
}

function Ring({ pct, label }: { pct: number; label: string }) {
  const r = 26, c = 2 * Math.PI * r;
  return (
    <div className="flex shrink-0 flex-col items-center">
      <div className="relative h-16 w-16 md:h-20 md:w-20">
        <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
          <circle cx="32" cy="32" r={r} fill="none" stroke="rgb(255 255 255 / 0.2)" strokeWidth="7" />
          <circle cx="32" cy="32" r={r} fill="none" stroke="#f5b82e" strokeWidth="7" strokeLinecap="round"
            strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-sm font-bold md:text-base" dir="ltr">{pct}%</span>
      </div>
      <span className="mt-1 text-[11px] text-blue-100">{label}</span>
    </div>
  );
}

function StatTile({ icon, label, value, tone, href }: { icon: string; label: string; value: string; tone: "blue" | "green" | "amber" | "rose"; href?: string }) {
  const c = {
    blue: "bg-blue-50 text-blue-800", green: "bg-emerald-50 text-emerald-700", amber: "bg-amber-50 text-amber-700", rose: "bg-rose-50 text-rose-700",
  }[tone];
  const body = (
    <>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg ${c}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-xl font-bold leading-tight" dir="ltr">{value}</span>
        <span className="block truncate text-xs text-slate-500">{label}</span>
      </span>
    </>
  );
  return href
    ? <Link href={href} className="card flex items-center gap-3 p-3 hover:border-blue-300">{body}</Link>
    : <div className="card flex items-center gap-3 p-3">{body}</div>;
}

function SectionTitle({ icon, href, more, children }: { icon: string; href?: string; more?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden="true">{icon}</span>
      <h2 className="flex-1 font-bold">{children}</h2>
      {href && more && <Link href={href} className="text-sm text-blue-800 underline">{more}</Link>}
    </div>
  );
}

async function Locked({ name, whatsapp, teacher, lessons }: {
  name: string; whatsapp: string; teacher: string; lessons: { id: number; title: string }[];
}) {
  const { t } = await getI18n();
  return (
    <>
      <section className="card space-y-4 py-8 text-center">
        <div className="text-5xl">🔒</div>
        <h1 className="h1">{t("اشتراكك متوقف")}</h1>
        <p className="text-slate-600">{t("يرجى التواصل مع")} {teacher} {t("لتجديده، وسيُفتح حسابك فور تسجيل الدفع.")}</p>
        {whatsapp && (
          <div className="flex flex-col items-center gap-2">
            <a href={whatsappLink(whatsapp, t("السلام عليكم، أنا {name} وأريد تجديد اشتراكي في المنصة.", { name }))} target="_blank"
              className="btn-green px-6 py-3 text-base">{t("تواصل عبر واتساب")}</a>
            <span className="text-sm text-slate-500" dir="ltr">{whatsapp}</span>
          </div>
        )}
      </section>
      {lessons.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold">{t("دروس مجانية متاحة لك")}</h2>
          {lessons.map((l) => (
            <Link key={l.id} href={`/lessons/${l.id}`} className={`card block font-semibold hover:border-blue-300 ${lessonTitleClass(l.title)}`}>{l.title}</Link>
          ))}
        </section>
      )}
    </>
  );
}
