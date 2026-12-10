import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { gradeMap, getGrades, getGroups, groupMap } from "@/lib/grades";
import { SubmitButton } from "@/components/client";
import { createAnnouncement, deleteAnnouncement, toggleAnnouncement } from "@/app/actions/teacher";
import { getI18n } from "@/i18n/server";
import { AnnouncementTarget } from "./target";
import { VoiceTextarea } from "@/components/voice-textarea";

export default async function Announcements() {
  const { t, dateTime } = await getI18n();
  const [gradeLabel, grades, groupList, groups, rows] = await Promise.all([
    gradeMap(), getGrades(), getGroups(), groupMap(),
    db.select().from(schema.announcements).orderBy(desc(schema.announcements.createdAt)),
  ]);
  return (
    <>
      <h1 className="h1">{t("الإعلانات")}</h1>
      <form action={createAnnouncement} className="card space-y-3">
        <VoiceTextarea name="body" rows={3} placeholder={t("مثال: حصة مراجعة يوم الخميس الساعة 7 مساءً")} required />
        <AnnouncementTarget grades={grades} groups={groupList} />
        <SubmitButton>{t("نشر الإعلان")}</SubmitButton>
      </form>
      <ul className="space-y-2">
        {rows.map((a) => (
          <li key={a.id} className={`card flex flex-wrap items-start gap-3 ${a.active ? "" : "opacity-60"}`}>
            <div className="flex-1">
              <p className="whitespace-pre-line">{a.body}</p>
              <p className="muted mt-1">{a.grade ? t(gradeLabel[a.grade] ?? "—") : t("كل الطلاب")}{a.groupId && groups.get(a.groupId) ? ` · ${t("مجموعة")} ${groups.get(a.groupId)!.name}` : a.grade ? ` · ${t("كل مجموعات الصف")}` : ""} · {dateTime(a.createdAt)}{!a.active && t(" · مخفي")}</p>
            </div>
            <form action={toggleAnnouncement.bind(null, a.id, !a.active)}>
              <SubmitButton className="btn-light">{a.active ? t("إخفاء") : t("إظهار")}</SubmitButton>
            </form>
            <form action={deleteAnnouncement.bind(null, a.id)}>
              <SubmitButton className="btn-danger" confirm={t("حذف الإعلان؟")}>{t("حذف")}</SubmitButton>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
