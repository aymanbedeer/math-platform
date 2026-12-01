import Link from "next/link";
import { headers } from "next/headers";
import { getSettings } from "@/lib/auth";
import { getGrades, getGroups } from "@/lib/grades";
import { getI18n } from "@/i18n/server";
import ImportStudents from "./import";

export default async function ImportPage() {
  const { t } = await getI18n();
  const s = await getSettings();
  const h = await headers();
  const loginUrl = `${h.get("x-forwarded-proto") || "https"}://${h.get("host")}/login`;
  const grades = (await getGrades()).map((g) => ({ id: g.id, name: t(g.name) }));
  const groups = await getGroups();
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1 flex-1">{t("استيراد طلاب من ملف")}</h1>
        <Link href="/t/students" className="btn-light">{t("قائمة الطلاب")}</Link>
      </div>
      <ImportStudents loginUrl={loginUrl} fee={s.monthlyFee} platform={s.platformName}
        grades={grades.map((g) => ({ ...g, groups: groups.filter((x) => x.gradeId === g.id).map((x) => x.name) }))} />
    </>
  );
}
