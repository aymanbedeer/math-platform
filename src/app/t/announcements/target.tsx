"use client";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";

type Opt = { id: number; name: string };

/** Grade (required) then a group of that grade (optional: empty = all groups). */
export function AnnouncementTarget({ grades, groups }: { grades: Opt[]; groups: (Opt & { gradeId: number })[] }) {
  const { t } = useI18n();
  const [grade, setGrade] = useState("");
  const [group, setGroup] = useState("");
  const box = useRef<HTMLDivElement>(null);
  // The form clears itself after publishing; clear the choices with it.
  useEffect(() => {
    const form = box.current?.closest("form");
    const clear = () => { setGrade(""); setGroup(""); };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  const gradeGroups = groups.filter((g) => String(g.gradeId) === grade);
  return (
    <div ref={box} className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="label">{t("الصف *")}</label>
        <select name="grade" className="input" value={grade} required
          onChange={(e) => { setGrade(e.target.value); setGroup(""); }}>
          <option value="" disabled>{t("اختر الصف")}</option>
          {grades.map((g) => <option key={g.id} value={g.id}>{t(g.name)}</option>)}
        </select>
      </div>
      <div>
        <label className="label">{t("المجموعة")}</label>
        <select name="group" className="input" value={group} disabled={!grade} onChange={(e) => setGroup(e.target.value)}>
          <option value="">{grade ? t("كل مجموعات الصف") : t("اختر الصف أولًا")}</option>
          {gradeGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </div>
    </div>
  );
}
