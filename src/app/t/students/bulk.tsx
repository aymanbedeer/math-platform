"use client";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { SubmitButton } from "@/components/client";
import { CredentialsList } from "@/components/credentials-list";
import { bulkResetPasswords, type BulkCred } from "@/app/actions/teacher";

/**
 * Bulk-edit bar for the students table. Lives inside the same <form> as the
 * row checkboxes (name="ids"); shows how many are selected and lets the
 * teacher move them to another group and/or grade in one step.
 */
export default function BulkBar({ groups, grades }: {
  groups: { grade: string; groups: { id: number; name: string }[] }[]; grades: { id: number; name: string }[];
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [logins, setLogins] = useState<number[] | null>(null);
  const selectedIds = () => Array.from(ref.current?.closest("form")?.querySelectorAll<HTMLInputElement>('input[name="ids"]:checked') ?? []).map((b) => Number(b.value));

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const boxes = () => Array.from(form.querySelectorAll<HTMLInputElement>('input[name="ids"]'));
    const update = () => { setCount(boxes().filter((b) => b.checked).length); setTotal(boxes().length); };
    update();
    form.addEventListener("change", update);
    return () => form.removeEventListener("change", update);
  }, []);

  const toggleAll = (on: boolean) => {
    const form = ref.current?.closest("form");
    form?.querySelectorAll<HTMLInputElement>('input[name="ids"]').forEach((b) => { b.checked = on; });
    form?.dispatchEvent(new Event("change"));
  };

  return (
    <div ref={ref} className="card flex flex-wrap items-end gap-3">
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" className="h-4 w-4" checked={total > 0 && count === total} onChange={(e) => toggleAll(e.target.checked)} />
        {count ? t("تم تحديد {n} طالب", { n: count }) : t("تحديد الكل")}
      </label>
      <div className="flex-1" />
      <div>
        <label className="label" title={t("اختيار مجموعة ينقل الطلاب إلى صفها أيضًا.")}>{t("نقل إلى المجموعة")}</label>
        <select name="group" className="input w-auto" defaultValue="" disabled={!count}>
          <option value="">{t("بدون تغيير")}</option>
          {groups.map((g) => (
            <optgroup key={g.grade} label={g.grade}>
              {g.groups.map((x) => <option key={x.id} value={x.id}>{g.grade} · {x.name}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      <div>
        <label className="label">{t("تغيير الصف")}</label>
        <select name="grade" className="input w-auto" defaultValue="" disabled={!count}>
          <option value="">{t("بدون تغيير")}</option>
          {grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input type="checkbox" name="clearGroup" className="h-4 w-4" disabled={!count} />
        {t("إزالة من المجموعة")}
      </label>
      {count > 0 ? <SubmitButton>{t("تطبيق على المحدد")}</SubmitButton> : <button type="button" className="btn-primary" disabled>{t("تطبيق على المحدد")}</button>}
      <button type="button" className="btn-green" disabled={!count} onClick={() => setLogins(selectedIds())}>{t("🔑 بيانات الدخول للمحدد")}</button>
      {logins && <LoginsDialog ids={logins} onClose={() => setLogins(null)} />}
    </div>
  );
}

const BATCH = 10;

/** Generates new passwords for the selected students (in small batches) and shows their login details. */
function LoginsDialog({ ids, onClose }: { ids: number[]; onClose: () => void }) {
  const { t } = useI18n();
  const [onlyNew, setOnlyNew] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{ rows: BulkCred[]; skipped: number } | null>(null);
  const [error, setError] = useState("");

  async function run() {
    setError("");
    setProgress({ done: 0, total: ids.length });
    const rows: BulkCred[] = [];
    let skipped = 0;
    try {
      for (let i = 0; i < ids.length; i += BATCH) {
        const res = await bulkResetPasswords(ids.slice(i, i + BATCH), onlyNew);
        rows.push(...res.rows);
        skipped += res.skipped;
        setProgress({ done: Math.min(i + BATCH, ids.length), total: ids.length });
      }
    } catch {
      setError(t("انقطع الاتصال. البيانات الظاهرة أدناه صحيحة، أعد المحاولة لبقية الطلاب."));
    }
    setResult({ rows, skipped });
    setProgress(null);
  }

  const close = () => {
    if (result?.rows.length && !window.confirm(t("هل نزّلت بيانات الدخول أو أرسلتها؟ لن تظهر كلمات المرور مرة أخرى."))) return;
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-3 sm:p-6" role="dialog" aria-modal="true">
      <div className="w-full max-w-4xl space-y-3 rounded-2xl bg-white p-4 shadow-xl sm:p-5">
        <div className="flex items-center gap-3">
          <h2 className="flex-1 text-lg font-bold">{t("بيانات الدخول للطلاب المحددين")}</h2>
          <button type="button" className="btn-light" onClick={close} disabled={!!progress}>{t("إغلاق")}</button>
        </div>
        {!result ? (
          <>
            <p className="text-sm">{t("كلمات المرور محفوظة بشكل مشفّر ولا يمكن عرضها، لذلك ستُولَّد كلمة مرور جديدة لكل طالب من {n} طالب محدد، ويبقى اسم المستخدم كما هو. بعدها تنزّل البيانات أو ترسلها عبر واتساب.", { n: ids.length })}</p>
            <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
              <span>
                <b>{t("فقط الطلاب الذين لم يسجّلوا الدخول بعد")}</b>
                <span className="muted block">{t("مناسب للطلاب المضافين من ملف Excel. إن ألغيت هذا الخيار يخرج الطلاب الآخرون من أجهزتهم ويحتاجون كلمة المرور الجديدة.")}</span>
              </span>
            </label>
            {progress ? (
              <div className="max-w-xs">
                <div className="h-2 overflow-hidden rounded bg-slate-200"><div className="h-full bg-blue-700 transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
                <p className="muted mt-1">{t("جارٍ التوليد {done} من {total}", progress)}</p>
              </div>
            ) : (
              <button type="button" className="btn-green" onClick={run}>{t("توليد بيانات الدخول")}</button>
            )}
          </>
        ) : (
          <>
            {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{error}</p>}
            {result.rows.length > 0 && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{t("تم توليد بيانات دخول جديدة لـ {n} طالب ✓", { n: result.rows.length })}</p>}
            {result.skipped > 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{t("تم تخطي {n} طالب لأنهم سجّلوا الدخول من قبل.", { n: result.skipped })}</p>}
            {result.rows.length > 0 && <CredentialsList rows={result.rows.map((r) => ({ ...r, key: r.id }))} loginUrl={`${window.location.origin}/login`} />}
          </>
        )}
      </div>
    </div>
  );
}
