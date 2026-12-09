import Link from "next/link";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { localDate } from "@/db/sql";
import { getSettings } from "@/lib/auth";
import { addDays, addMonths, monthStart, today } from "@/lib/dates";
import { getGrades, getGroups } from "@/lib/grades";
import { listStudents, type StudentRow } from "@/lib/students";
import { StatusBadge, whatsappLink } from "@/components/ui";
import Avatar from "@/components/avatar";
import LogoMark from "@/components/logo";
import { BarChart, Progress, SegmentBar } from "@/components/mini-charts";
import { dismissRequest } from "@/app/actions/teacher";
import { getI18n } from "@/i18n/server";

const TZ = process.env.APP_TIMEZONE || "Africa/Cairo";

export default async function Summary() {
  const { t, lang, date, dateTime, money } = await getI18n();
  const td = today();
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86400000);
  const sixMonthsFrom = addMonths(monthStart(td), -5);

  // Everything in parallel: each query is one round trip to the database.
  const [s, students, grades, groups, monthly, requests, toMark, views, topLessons, upcoming, lastPayments, liveAnnouncements] = await Promise.all([
    getSettings(),
    getSettings().then((x) => listStudents(x.graceDays)),
    getGrades(),
    getGroups(),
    db.select({
      month: sql<string>`substr(${localDate(schema.payments.createdAt)}, 1, 7)`.as("month"),
      total: sql<number>`sum(${schema.payments.amount})::int`,
      n: sql<number>`count(*)::int`,
    }).from(schema.payments).where(gte(localDate(schema.payments.createdAt), sixMonthsFrom)).groupBy(sql`1`),
    db.select().from(schema.passwordRequests).where(eq(schema.passwordRequests.handled, false)),
    db.select({ id: schema.tasks.id, title: schema.tasks.title, gradeId: schema.tasks.gradeId, n: sql<number>`count(*)::int` })
      .from(schema.taskSubmissions).innerJoin(schema.tasks, eq(schema.tasks.id, schema.taskSubmissions.taskId))
      .where(eq(schema.taskSubmissions.graded, false))
      .groupBy(schema.tasks.id, schema.tasks.title, schema.tasks.gradeId).orderBy(sql`4 desc`),
    db.select({ day: localDate(schema.lessonViews.lastViewedAt).as("day"), n: sql<number>`count(*)::int` })
      .from(schema.lessonViews).where(gte(schema.lessonViews.lastViewedAt, new Date(now.getTime() - 8 * 86400000))).groupBy(sql`1`),
    db.select({ id: schema.lessons.id, title: schema.lessons.title, grade: schema.units.grade, n: sql<number>`count(*)::int` })
      .from(schema.lessonViews)
      .innerJoin(schema.lessons, eq(schema.lessons.id, schema.lessonViews.lessonId))
      .innerJoin(schema.units, eq(schema.units.id, schema.lessons.unitId))
      .where(gte(schema.lessonViews.lastViewedAt, weekAgo))
      .groupBy(schema.lessons.id, schema.lessons.title, schema.units.grade).orderBy(sql`4 desc`).limit(5),
    db.select({
      task: schema.tasks,
      submitted: sql<number>`(select count(*)::int from task_submissions s where s.task_id = "tasks"."id")`,
    }).from(schema.tasks)
      .where(and(eq(schema.tasks.published, true), gte(schema.tasks.dueAt, now), lte(schema.tasks.dueAt, new Date(now.getTime() + 7 * 86400000))))
      .orderBy(schema.tasks.dueAt).limit(5),
    db.select({ p: schema.payments, name: schema.users.fullName })
      .from(schema.payments).innerJoin(schema.users, eq(schema.users.id, schema.payments.studentId))
      .orderBy(desc(schema.payments.createdAt)).limit(5),
    db.$count(schema.announcements, eq(schema.announcements.active, true)),
  ]);

  // ---- derived numbers ----
  const gradeName = new Map(grades.map((g) => [g.id, g.name]));
  const count = (st: string) => students.filter((x) => x.status === st).length;
  const total = students.length;
  const active = count("active"), grace = count("grace"), locked = count("locked");
  const exempt = students.filter((x) => x.exempt).length;
  const thisMonth = td.slice(0, 7);
  const newThisMonth = students.filter((x) => localYmd(x.createdAt).startsWith(thisMonth)).length;
  const seenWeek = students.filter((x) => x.lastSeenAt && x.lastSeenAt >= weekAgo).length;
  const neverSeen = students.filter((x) => !x.lastSeenAt).length;
  const toMarkTotal = toMark.reduce((a, r) => a + r.n, 0);

  const months = Array.from({ length: 6 }, (_, i) => addMonths(monthStart(td), i - 5).slice(0, 7));
  const byMonth = new Map(monthly.map((m) => [m.month, m]));
  const monthFmt = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ar-EG", { month: "short", timeZone: "UTC" });
  const monthLabel = (m: string) => monthFmt.format(new Date(m + "-15T12:00:00Z"));
  const collected = byMonth.get(thisMonth)?.total ?? 0;
  const paymentsCount = byMonth.get(thisMonth)?.n ?? 0;
  const lastMonthTotal = byMonth.get(months[4])?.total ?? 0;
  const change = lastMonthTotal ? Math.round(((collected - lastMonthTotal) / lastMonthTotal) * 100) : null;
  const sixTotal = months.reduce((a, m) => a + (byMonth.get(m)?.total ?? 0), 0);

  const days = Array.from({ length: 7 }, (_, i) => addDays(td, i - 6));
  const viewsByDay = new Map(views.map((v) => [v.day, v.n]));
  const dayFmt = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ar-EG", { weekday: "short", timeZone: "UTC" });
  const weekViews = days.reduce((a, d) => a + (viewsByDay.get(d) ?? 0), 0);

  const weekEnd = addDays(td, 7);
  const expiring = students
    .filter((x) => !x.exempt && !x.suspended && x.expiresAt && x.expiresAt >= td && x.expiresAt <= weekEnd)
    .sort((a, b) => a.expiresAt!.localeCompare(b.expiresAt!));
  const graceList = students.filter((x) => x.status === "grace");
  const byUsername = new Map(students.map((x) => [x.username, x]));
  const eligible = (gradeId: number, groupId: number | null) =>
    students.filter((x) => x.grade === gradeId && (!groupId || x.groupId === groupId) && x.status !== "locked").length;

  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(now));
  const greeting = hour < 12 ? t("صباح الخير") : t("مساء الخير");
  const attention = requests.length + toMarkTotal + expiring.length + graceList.length;

  const statusParts = [
    { label: t("مفعّلون"), value: active, color: "bg-emerald-500", dot: "bg-emerald-500" },
    { label: t("في فترة السماح"), value: grace, color: "bg-amber-400", dot: "bg-amber-400" },
    { label: t("موقوفون"), value: locked, color: "bg-rose-500", dot: "bg-rose-500" },
  ];

  return (
    <>
      {/* ---- Hero ---- */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1f3a93] to-[#13265f] p-5 text-white shadow-lg md:p-7">
        <LogoMark className="pointer-events-none absolute -bottom-6 end-[-1.5rem] hidden h-56 w-56 text-white/10 md:block" />
        <div className="relative">
          <p className="text-sm text-blue-100">{date(td)}</p>
          <h1 className="mt-1 text-2xl font-bold md:text-3xl">{greeting}{lang === "en" ? "," : "،"} {withMister(s.teacherName, t("مستر"))} <span aria-hidden="true">👋</span></h1>
          <p className="mt-2 max-w-xl text-sm text-blue-100 md:text-base">
            {attention > 0
              ? t("لديك {n} أمرًا يحتاج انتباهك اليوم، وتم تحصيل {money} هذا الشهر.", { n: attention, money: money(collected) })
              : t("كل شيء على ما يرام اليوم، وتم تحصيل {money} هذا الشهر.", { money: money(collected) })}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/t/students/new" className="btn bg-amber-400 text-slate-900 hover:bg-amber-300"><Icon name="plus" />{t("إضافة طالب")}</Link>
            <Link href="/t/tasks/new" className="btn bg-white/15 text-white hover:bg-white/25"><Icon name="task" />{t("مهمة جديدة")}</Link>
            <Link href="/t/announcements" className="btn bg-white/15 text-white hover:bg-white/25"><Icon name="megaphone" />{t("إعلان جديد")}</Link>
            <Link href="/t/content" className="btn bg-white/15 text-white hover:bg-white/25"><Icon name="book" />{t("المحتوى")}</Link>
          </div>
        </div>
      </section>

      {/* ---- KPI tiles ---- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon="users" tone="blue" label={t("إجمالي الطلاب")} value={total}
          sub={newThisMonth ? t("+{n} هذا الشهر", { n: newThisMonth }) : t("لا جديد هذا الشهر")} />
        <Kpi icon="cash" tone="gold" label={t("تحصيل هذا الشهر")} value={money(collected)}
          sub={change === null ? t("{n} دفعة", { n: paymentsCount })
            : <span className={change >= 0 ? "text-emerald-700" : "text-rose-700"} dir="ltr">{change >= 0 ? "▲" : "▼"} {Math.abs(change)}%</span>}
          subNote={change === null ? undefined : t("عن الشهر الماضي")} />
        <Kpi icon="eye" tone="green" label={t("دخلوا خلال أسبوع")} value={`${seenWeek}/${total}`}
          sub={neverSeen ? t("{n} لم يدخلوا أبدًا", { n: neverSeen }) : t("الجميع دخل مرة على الأقل")} />
        <Kpi icon="check" tone={toMarkTotal ? "amber" : "slate"} label={t("بانتظار التصحيح")} value={toMarkTotal}
          sub={toMarkTotal ? t("في {n} مهمة", { n: toMark.length }) : t("لا شيء الآن")} href="/t/content?tab=tasks" />
      </div>

      {/* ---- Money + subscriptions ---- */}
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card lg:col-span-3">
          <div className="mb-4 flex flex-wrap items-baseline gap-2">
            <h2 className="flex-1 font-bold">{t("التحصيل آخر 6 أشهر")}</h2>
            <span className="muted">{t("الإجمالي")}: <b className="text-slate-900">{money(sixTotal)}</b></span>
          </div>
          <BarChart highlight={thisMonth} format={money}
            data={months.map((m) => ({ key: m, label: monthLabel(m), value: byMonth.get(m)?.total ?? 0,
              tip: `${monthLabel(m)}: ${money(byMonth.get(m)?.total ?? 0)} (${t("{n} دفعة", { n: byMonth.get(m)?.n ?? 0 })})` }))} />
          <div className="mt-3 flex justify-end"><Link href="/t/reports" className="text-sm font-semibold text-blue-800 hover:underline">{t("كل التقارير")} <span className="inline-block ltr:rotate-180">←</span></Link></div>
        </section>

        <section className="card lg:col-span-2">
          <h2 className="mb-1 font-bold">{t("حالة الاشتراكات")}</h2>
          <p className="muted mb-4">{t("{n} طالب", { n: total })}{exempt ? ` · ${t("{n} معفى", { n: exempt })}` : ""}</p>
          <SegmentBar parts={statusParts} className="h-5" />
          <ul className="mt-4 space-y-2.5">
            {statusParts.map((p) => (
              <li key={p.label} className="flex items-center gap-2 text-sm">
                <span className={`h-3 w-3 rounded-full ${p.dot}`} />
                <span className="flex-1 text-slate-700">{p.label}</span>
                <b className="text-slate-900">{p.value}</b>
                <span className="w-12 text-end text-slate-500" dir="ltr">{total ? Math.round((p.value / total) * 100) : 0}%</span>
              </li>
            ))}
          </ul>
          <Link href="/t/students" className="btn-light mt-4 w-full">{t("إدارة الطلاب")}</Link>
        </section>
      </div>

      {/* ---- Needs attention ---- */}
      <section className="card space-y-5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600"><Icon name="bell" /></span>
          <h2 className="flex-1 font-bold">{t("يحتاج انتباهك")}</h2>
          {attention > 0 && <span className="badge bg-rose-600 text-white">{attention}</span>}
        </div>

        {attention === 0 && <p className="muted">{t("لا يوجد ما يحتاج متابعة الآن 🎉")}</p>}

        {requests.length > 0 && (
          <Block title={t("طلبات «نسيت كلمة المرور»")} tone="rose">
            <ul className="divide-y divide-slate-100">
              {requests.map((r) => {
                const st = byUsername.get(r.username);
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <span className="flex-1">
                      {st ? <Link className="font-semibold text-blue-800 underline" href={`/t/students/${st.id}`}>{st.fullName}</Link>
                        : <span className="text-slate-500">{t("اسم مستخدم غير موجود")}</span>}
                      <span className="mx-2 text-slate-400" dir="ltr">{r.username}</span>
                      <span className="text-slate-400">{dateTime(r.createdAt)}</span>
                    </span>
                    <form action={dismissRequest.bind(null, r.id)}><button className="btn-light">{t("تجاهل")}</button></form>
                  </li>
                );
              })}
            </ul>
          </Block>
        )}

        {toMark.length > 0 && (
          <Block title={t("تسليمات تنتظر التصحيح")} tone="amber">
            <ul className="grid gap-2 sm:grid-cols-2">
              {toMark.map((r) => (
                <li key={r.id}>
                  <Link href={`/t/tasks/${r.id}`} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm hover:border-amber-300 hover:bg-amber-50/50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-slate-900">{r.title}</span>
                      <span className="text-slate-500">{t(gradeName.get(r.gradeId) ?? "—")}</span>
                    </span>
                    <span className="badge bg-amber-100 text-amber-800">{t("{n} تحتاج تصحيح", { n: r.n })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Block>
        )}

        {expiring.length > 0 && (
          <Block title={t("ينتهي اشتراكهم خلال أسبوع")} note={t("تواصل مع الطالب قبل الإيقاف.")} tone="blue">
            <StudentMiniList rows={expiring} s={s} />
          </Block>
        )}

        {graceList.length > 0 && (
          <Block title={t("في فترة السماح الآن")} tone="amber"
            note={`${t("سيتوقف حسابهم تلقائيًا بعد")} ${s.graceDays} ${t("يوم من تاريخ الانتهاء.")}`}>
            <StudentMiniList rows={graceList} s={s} />
          </Block>
        )}
      </section>

      {/* ---- Grades & groups ---- */}
      <section className="space-y-3">
        <h2 className="font-bold">{t("الطلاب حسب الصف والمجموعة")}</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {grades.map((g) => {
            const gs = students.filter((x) => x.grade === g.id);
            const gg = groups.filter((x) => x.gradeId === g.id);
            const rows = [
              ...gg.map((x) => ({ key: String(x.id), name: t("مجموعة {name}", { name: x.name }), n: gs.filter((st) => st.groupId === x.id).length })),
              { key: "none", name: t("بدون مجموعة"), n: gs.filter((st) => !st.groupId).length },
            ].filter((r) => r.key !== "none" || r.n > 0);
            const maxN = Math.max(1, ...rows.map((r) => r.n));
            return (
              <div key={g.id} className="card">
                <div className="flex items-baseline gap-2">
                  <h3 className="flex-1 font-bold text-slate-900">{t(g.name)}</h3>
                  <span className="text-2xl font-bold text-blue-800">{gs.length}</span>
                </div>
                <SegmentBar className="mt-3 h-2" parts={[
                  { label: t("مفعّلون"), value: gs.filter((x) => x.status === "active").length, color: "bg-emerald-500" },
                  { label: t("في فترة السماح"), value: gs.filter((x) => x.status === "grace").length, color: "bg-amber-400" },
                  { label: t("موقوفون"), value: gs.filter((x) => x.status === "locked").length, color: "bg-rose-500" },
                ]} />
                <div className="mt-1.5 flex gap-3 text-xs text-slate-500">
                  <span>{t("مفعّل")} {gs.filter((x) => x.status === "active").length}</span>
                  <span>{t("سماح")} {gs.filter((x) => x.status === "grace").length}</span>
                  <span>{t("موقوف")} {gs.filter((x) => x.status === "locked").length}</span>
                </div>
                <ul className="mt-4 space-y-2">
                  {rows.map((r) => (
                    <li key={r.key} className="text-sm">
                      <div className="mb-1 flex justify-between"><span className="text-slate-700">{r.name}</span><b>{r.n}</b></div>
                      <Progress value={r.n / maxN} color="bg-blue-800/80" />
                    </li>
                  ))}
                  {!rows.length && <li className="muted">{t("لا توجد مجموعات")}</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---- Activity ---- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <div className="mb-4 flex flex-wrap items-baseline gap-2">
            <h2 className="flex-1 font-bold">{t("نشاط مشاهدة الدروس")}</h2>
            <span className="muted">{t("آخر 7 أيام")}: <b className="text-slate-900">{weekViews}</b></span>
          </div>
          <BarChart highlight={td} height={100}
            data={days.map((d) => ({ key: d, label: dayFmt.format(new Date(d + "T12:00:00Z")), value: viewsByDay.get(d) ?? 0,
              tip: `${date(d)}: ${t("{n} مشاهدة", { n: viewsByDay.get(d) ?? 0 })}` }))} />
          <h3 className="mb-2 mt-5 text-sm font-bold text-slate-700">{t("الأكثر مشاهدة هذا الأسبوع")}</h3>
          {topLessons.length ? (
            <ol className="space-y-2">
              {topLessons.map((l, i) => (
                <li key={l.id} className="flex items-center gap-3 text-sm">
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${i === 0 ? "bg-amber-400 text-slate-900" : "bg-slate-100 text-slate-600"}`}>{i + 1}</span>
                  <Link href={`/t/lessons/${l.id}`} className="min-w-0 flex-1 truncate text-slate-800 hover:text-blue-800 hover:underline">{l.title}</Link>
                  <span className="text-xs text-slate-500">{t(gradeName.get(l.grade) ?? "—")}</span>
                  <b className="w-8 text-end">{l.n}</b>
                </li>
              ))}
            </ol>
          ) : <p className="muted">{t("لا توجد مشاهدات هذا الأسبوع")}</p>}
        </section>

        <div className="space-y-4">
          <section className="card">
            <div className="mb-3 flex items-baseline gap-2">
              <h2 className="flex-1 font-bold">{t("مهام تُسلَّم قريبًا")}</h2>
              <Link href="/t/content?tab=tasks" className="text-sm font-semibold text-blue-800 hover:underline">{t("كل المهام")}</Link>
            </div>
            {upcoming.length ? (
              <ul className="space-y-3">
                {upcoming.map(({ task, submitted }) => {
                  const of = eligible(task.gradeId, task.groupId);
                  return (
                    <li key={task.id} className="text-sm">
                      <div className="mb-1 flex items-center gap-2">
                        <Link href={`/t/tasks/${task.id}`} className="min-w-0 flex-1 truncate font-semibold text-slate-900 hover:text-blue-800">{task.title}</Link>
                        <span className="text-xs text-slate-500">{t(gradeName.get(task.gradeId) ?? "—")} · {dateTime(task.dueAt)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1"><Progress value={of ? submitted / of : 0} color="bg-emerald-500" /></div>
                        <span className="text-xs text-slate-600">{t("{a} من {b} سلّموا", { a: submitted, b: of })}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="muted">{t("لا توجد مهام موعدها خلال أسبوع")}</p>}
          </section>

          <section className="card">
            <div className="mb-3 flex items-baseline gap-2">
              <h2 className="flex-1 font-bold">{t("آخر المدفوعات")}</h2>
              <Link href="/t/reports" className="text-sm font-semibold text-blue-800 hover:underline">{t("التقارير")}</Link>
            </div>
            {lastPayments.length ? (
              <ul className="divide-y divide-slate-100">
                {lastPayments.map(({ p, name }) => (
                  <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                    <Avatar user={{ id: p.studentId, fullName: name, avatarKey: null }} className="h-8 w-8 text-xs" />
                    <span className="min-w-0 flex-1">
                      <Link href={`/t/students/${p.studentId}`} className="block truncate font-semibold text-slate-900 hover:text-blue-800">{name}</Link>
                      <span className="text-xs text-slate-500">{dateTime(p.createdAt)} · {p.method === "cash" ? t("نقدًا") : t("تحويل")}</span>
                    </span>
                    <b className="text-emerald-700">{money(p.amount)}</b>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">{t("لا توجد مدفوعات")}</p>}
          </section>

          <Link href="/t/announcements" className="card flex items-center gap-3 hover:border-blue-300">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-800"><Icon name="megaphone" /></span>
            <span className="flex-1">
              <span className="block font-bold">{t("الإعلانات")}</span>
              <span className="muted">{t("{n} إعلان ظاهر للطلاب الآن", { n: liveAnnouncements })}</span>
            </span>
            <span className="inline-block text-slate-400 ltr:rotate-180">←</span>
          </Link>
        </div>
      </div>
    </>
  );
}

function localYmd(d: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

const tones = {
  blue: "bg-blue-50 text-blue-800",
  gold: "bg-amber-50 text-amber-600",
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  rose: "bg-rose-50 text-rose-700",
  slate: "bg-slate-100 text-slate-500",
} as const;

function Kpi({ icon, tone, label, value, sub, subNote, href }: {
  icon: IconName; tone: keyof typeof tones; label: string; value: React.ReactNode;
  sub?: React.ReactNode; subNote?: string; href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center gap-2">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}><Icon name={icon} /></span>
        <span className="text-xs font-medium text-slate-500 sm:text-sm">{label}</span>
      </div>
      <div className="mt-3 text-2xl font-bold text-slate-900 md:text-3xl">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}{subNote && <span className="ms-1">{subNote}</span>}</div>}
    </>
  );
  return href
    ? <Link href={href} className="card block transition hover:border-blue-300 hover:shadow">{body}</Link>
    : <div className="card">{body}</div>;
}

function Block({ title, note, tone, children }: { title: string; note?: string; tone: "rose" | "amber" | "blue"; children: React.ReactNode }) {
  const bar = { rose: "border-rose-400", amber: "border-amber-400", blue: "border-blue-700" }[tone];
  return (
    <div className={`border-s-4 ps-3 ${bar}`}>
      <h3 className="font-bold text-slate-800">{title}</h3>
      {note && <p className="muted">{note}</p>}
      <div className="mt-2">{children}</div>
    </div>
  );
}

async function StudentMiniList({ rows, s }: { rows: StudentRow[]; s: schema.Settings }) {
  const { t, date } = await getI18n();
  const grades = await getGrades();
  const gradeName = new Map(grades.map((g) => [g.id, g.name]));
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
          <Avatar user={x} className="h-8 w-8 text-xs" />
          <Link href={`/t/students/${x.id}`} className="font-semibold text-blue-800 underline">{x.fullName}</Link>
          <span className="text-slate-500">{t(gradeName.get(x.grade ?? 0) ?? "—")}</span>
          <StatusBadge status={x.status} />
          <span className="flex-1 text-slate-500">{t("ينتهي")} {date(x.expiresAt)}</span>
          {x.parentPhone && (
            <a className="btn-light py-1" target="_blank" href={whatsappLink(x.parentPhone,
              t("السلام عليكم، نذكّركم بأن اشتراك {name} في {platform} ينتهي يوم {date}.", { name: x.fullName, platform: s.platformName, date: date(x.expiresAt) }))}>
              {t("تواصل عبر واتساب")}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

type IconName = "plus" | "task" | "megaphone" | "book" | "users" | "cash" | "eye" | "check" | "bell";
function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, React.ReactNode> = {
    plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
    task: <><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
    megaphone: <><path d="m3 11 18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" /></>,
    book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
    cash: <><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></>,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
    check: <><path d="M20 6 9 17l-5-5" /></>,
    bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
  };
  return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

/** "مستر البسيوني" / "Mr. Albasyouni": adds the title unless the saved name already starts with one. */
function withMister(name: string, title: string) {
  return /^(مستر|مِستر|أ\.|أ\/|الأستاذ|أستاذ|Mr\.?|Mrs\.?|Ms\.?|Dr\.?)(\s|$)/i.test(name.trim()) ? name : `${title} ${name}`;
}
