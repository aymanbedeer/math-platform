"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { CopyButton } from "@/components/client";
import { WhatsAppSend, credentialsText } from "@/components/credentials";
import { checkStudentImport, importStudents, type ImportCheck } from "@/app/actions/teacher";
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS, gridToRows, type ImportRow } from "@/lib/import-columns";
import { readSheet, saveBlob, writeXlsx } from "@/lib/sheet";

type Grade = { id: number; name: string; groups: string[] };
type Row = ImportRow & { line: number };
type Created = Row & { username: string; password: string };
type Failed = Row & { error: string };

const BATCH = 10;

export default function ImportStudents({ grades, loginUrl, fee, platform }: { grades: Grade[]; loginUrl: string; fee: number; platform: string }) {
  const { t, lang } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [check, setCheck] = useState<ImportCheck>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [created, setCreated] = useState<Created[] | null>(null);
  const [failed, setFailed] = useState<Failed[]>([]);

  const header = (c: (typeof IMPORT_COLUMNS)[number]) => t(c.ar) + (c.required ? " *" : "");

  function downloadTemplate() {
    const help: string[][] = [
      [t("الصف"), t("المجموعات")],
      ...grades.map((g) => [g.name, g.groups.join(" ، ") || "—"]),
      [],
      [t("التعليمات")],
      [t("• اكتب طالبًا واحدًا في كل سطر في الورقة الأولى، ولا تغيّر أسماء الأعمدة.")],
      [t("• الأعمدة المطلوبة: اسم الطالب والصف. اكتب الصف كما يظهر في الجدول أعلاه (أو اختره من القائمة).")],
      [t("• المجموعة اختيارية، ويجب أن تكون من مجموعات الصف نفسه.")],
      [t("• اترك اسم المستخدم وكلمة المرور فارغين لتوليدهما تلقائيًا.")],
      [t("• الأشهر المدفوعة: اتركها فارغة أو 0 إن لم يدفع بعد. المبلغ اختياري (يُحسب من الرسوم الشهرية إن تُرك فارغًا).")],
      [t("• احفظ الملف بصيغة xlsx أو CSV ثم ارفعه في المنصة.")],
    ];
    saveBlob(writeXlsx([
      { name: t("الطلاب"), rtl: lang === "ar", rows: [IMPORT_COLUMNS.map(header)], widths: [28, 18, 16, 18, 18, 26, 16, 16, 16, 16], lists: { 1: grades.map((g) => g.name) } },
      { name: t("التعليمات"), rtl: lang === "ar", rows: help, widths: [30, 60] },
    ]), "students-template.xlsx");
  }

  async function onFile(file: File | undefined) {
    setError(""); setRows(null); setCheck([]); setCreated(null); setFailed([]);
    if (!file) return;
    setFileName(file.name);
    setBusy(true);
    try {
      let grid: string[][];
      try {
        grid = await readSheet(file);
      } catch (e) {
        setError((e as Error).message === "xls"
          ? t("هذا ملف إكسل قديم (xls). افتحه في إكسل واحفظه بصيغة xlsx أو CSV ثم ارفعه.")
          : t("تعذّرت قراءة الملف. استخدم ملف xlsx أو CSV."));
        return;
      }
      const { rows: found, missing } = gridToRows(grid);
      if (missing.length) {
        setError(t("لم نجد عمود {cols} في الملف. استخدم القالب، أو اجعل السطر الأول عناوين الأعمدة.", {
          cols: missing.map((f) => "«" + t(IMPORT_COLUMNS.find((c) => c.field === f)!.ar) + "»").join(" ، "),
        }));
        return;
      }
      if (!found.length) { setError(t("الملف لا يحتوي على طلاب تحت سطر العناوين.")); return; }
      if (found.length > MAX_IMPORT_ROWS) { setError(t("الحد الأقصى {n} طالب في الملف الواحد. قسّم الملف وارفعه على دفعات.", { n: MAX_IMPORT_ROWS })); return; }
      const res = await checkStudentImport(found.map(strip));
      setCheck(res);
      // Show the grade/group as the platform names them, once matched.
      setRows(found.map((r, i) => ({ ...r, grade: res[i]?.grade || r.grade, group: res[i]?.group || r.group })));
    } catch {
      setError(t("حدث خطأ أثناء فحص الملف. حاول مرة أخرى."));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function runImport() {
    if (!rows) return;
    const ready = rows.filter((_, i) => !check[i]?.errors.length);
    if (!ready.length) return;
    setBusy(true);
    setProgress({ done: 0, total: ready.length });
    const ok: Created[] = [];
    const bad: Failed[] = rows.flatMap((r, i) => (check[i]?.errors.length ? [{ ...r, error: check[i].errors.join(" · ") }] : []));
    for (let i = 0; i < ready.length; i += BATCH) {
      const part = ready.slice(i, i + BATCH);
      try {
        const res = await importStudents(part.map(strip));
        part.forEach((r, k) => {
          const x = res[k];
          if (x?.ok) ok.push({ ...r, username: x.username, password: x.password });
          else bad.push({ ...r, error: x?.error || t("تعذّر الحفظ") });
        });
      } catch {
        part.forEach((r) => bad.push({ ...r, error: t("انقطع الاتصال. تأكد من قائمة الطلاب قبل إعادة المحاولة.") }));
      }
      setProgress({ done: Math.min(i + BATCH, ready.length), total: ready.length });
    }
    bad.sort((a, b) => a.line - b.line);
    setCreated(ok); setFailed(bad); setRows(null); setProgress(null); setBusy(false);
  }

  function downloadCredentials() {
    if (!created) return;
    const head = [t("اسم الطالب"), t("الصف"), t("المجموعة"), t("اسم المستخدم"), t("كلمة المرور"), t("رابط الدخول")];
    saveBlob(writeXlsx([{
      name: t("بيانات الدخول"), rtl: lang === "ar", widths: [28, 18, 16, 16, 16, 40],
      rows: [head, ...created.map((r) => [r.fullName, r.grade, r.group, r.username, r.password, loginUrl])],
    }]), "student-logins.xlsx");
  }

  const msg = (r: { fullName: string; username: string; password: string }) =>
    credentialsText(t, { name: r.fullName, username: r.username, password: r.password, loginUrl });
  const allText = (created ?? []).map(msg).join("\n\n");

  // ---------- Result ----------
  if (created) {
    return (
      <div className="space-y-4">
        {created.length > 0 && <Notice kind="ok">{t("تمت إضافة {n} طالب ✓", { n: created.length })}</Notice>}
        {failed.length > 0 && <Notice kind="warn">{t("لم تتم إضافة {n} سطر. صحّحها في الملف وارفعها مرة أخرى.", { n: failed.length })}</Notice>}
        {created.length > 0 && (
          <div className="card space-y-3">
            <p className="text-sm font-semibold text-emerald-900">{t("نزّل بيانات الدخول الآن وسلّمها للطلاب. لن تظهر كلمات المرور مرة أخرى.")}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary" onClick={downloadCredentials}>{t("تنزيل بيانات الدخول (Excel)")}</button>
              <CopyButton text={allText} label={t("نسخ كل البيانات كنص")} />
              <button type="button" className="btn-light" onClick={() => window.print()}>{t("طباعة")}</button>
            </div>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>{t("اسم الطالب")}</th><th>{t("الصف")}</th><th>{t("المجموعة")}</th><th>{t("اسم المستخدم")}</th><th>{t("كلمة المرور")}</th><th className="print:hidden">{t("واتساب")}</th></tr></thead>
                <tbody>
                  {created.map((r) => (
                    <tr key={r.line}>
                      <td className="font-semibold">{r.fullName}</td><td>{r.grade}</td><td>{r.group || "—"}</td>
                      <td dir="ltr" className="text-end font-mono">{r.username}</td><td dir="ltr" className="text-end font-mono">{r.password}</td>
                      <td className="print:hidden">{r.parentPhone ? <WhatsAppSend small phone={r.parentPhone} text={msg(r)} /> : <span className="muted">{t("لا يوجد رقم")}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {failed.length > 0 && (
          <div className="card overflow-x-auto p-0">
            <table className="tbl">
              <thead><tr><th>{t("السطر")}</th><th>{t("اسم الطالب")}</th><th>{t("السبب")}</th></tr></thead>
              <tbody>{failed.map((r) => <tr key={r.line}><td>{r.line}</td><td>{r.fullName || "—"}</td><td className="text-rose-700">{r.error}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap gap-2 print:hidden">
          <Link href="/t/students" className="btn-light">{t("قائمة الطلاب")}</Link>
          <button type="button" className="btn-light" onClick={() => { setCreated(null); setFailed([]); setFileName(""); }}>{t("استيراد ملف آخر")}</button>
        </div>
        <p className="muted hidden print:block">{platform} · {loginUrl}</p>
      </div>
    );
  }

  const errorCount = rows ? rows.filter((_, i) => check[i]?.errors.length).length : 0;
  const readyCount = rows ? rows.length - errorCount : 0;

  return (
    <div className="space-y-4">
      <div className="card space-y-4">
        <div className="flex flex-wrap items-start gap-3">
          <span className="badge bg-blue-100 text-blue-800">1</span>
          <div className="flex-1 space-y-2">
            <p className="font-semibold">{t("نزّل القالب واملأه في إكسل أو Google Sheets")}</p>
            <p className="muted">{t("طالب في كل سطر. المطلوب فقط: اسم الطالب والصف. اسم المستخدم وكلمة المرور يُولَّدان تلقائيًا إن تركتهما فارغين.")}</p>
            <button type="button" className="btn-light" onClick={downloadTemplate}>{t("تنزيل القالب (Excel)")}</button>
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          <span className="badge bg-blue-100 text-blue-800">2</span>
          <div className="flex-1 space-y-2">
            <p className="font-semibold">{t("ارفع الملف لمراجعته قبل الإضافة")}</p>
            <p className="muted">{t("الصيغ المقبولة: xlsx أو CSV، وحتى {n} طالب في الملف. يُقرأ الملف على جهازك ولا يُرفع كما هو.", { n: MAX_IMPORT_ROWS })}</p>
            <label className={`btn-primary inline-flex cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
              {busy && !progress ? t("جارٍ...") : t("اختيار الملف")}
              <input ref={fileRef} type="file" className="sr-only" disabled={busy}
                accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            {fileName && <span className="muted ms-3" dir="ltr">{fileName}</span>}
          </div>
        </div>
      </div>

      {error && <Notice kind="error">{error}</Notice>}

      {rows && (
        <>
          <div className="card flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm">
              {t("في الملف {n} طالب:", { n: rows.length })}{" "}
              <span className="font-semibold text-emerald-700">{t("{n} جاهز", { n: readyCount })}</span>
              {errorCount > 0 && <> · <span className="font-semibold text-rose-700">{t("{n} به أخطاء ولن يُضاف", { n: errorCount })}</span></>}
            </p>
            {progress ? (
              <div className="w-48">
                <div className="h-2 overflow-hidden rounded bg-slate-200"><div className="h-full bg-blue-700 transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
                <p className="muted mt-1 text-center">{t("جارٍ الإضافة {done} من {total}", progress)}</p>
              </div>
            ) : (
              <button type="button" className="btn-primary" disabled={!readyCount || busy} onClick={runImport}>
                {t("إضافة {n} طالب", { n: readyCount })}
              </button>
            )}
          </div>
          {fee > 0 && rows.some((r) => r.months && !r.amount) && <Notice>{t("المبلغ غير المكتوب يُحسب من الرسوم الشهرية ({fee}) × عدد الأشهر.", { fee })}</Notice>}
          <div className="card overflow-x-auto p-0">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("السطر")}</th><th>{t("اسم الطالب")}</th><th>{t("الصف")}</th><th>{t("المجموعة")}</th>
                  <th>{t("رقم الهاتف")}</th><th>{t("اسم المستخدم")}</th><th>{t("الأشهر")}</th><th>{t("الحالة")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const c = check[i] ?? { errors: [], warnings: [] };
                  return (
                    <tr key={r.line} className={c.errors.length ? "bg-rose-50" : c.warnings.length ? "bg-amber-50" : ""}>
                      <td className="text-slate-500">{r.line}</td>
                      <td className="font-semibold">{r.fullName || "—"}</td>
                      <td className="whitespace-nowrap">{r.grade || "—"}</td>
                      <td className="whitespace-nowrap">{r.group || "—"}</td>
                      <td dir="ltr" className="text-end">{r.parentPhone || "—"}</td>
                      <td dir="ltr" className="text-end font-mono">{r.username || <span className="font-sans text-slate-400">{t("تلقائي")}</span>}</td>
                      <td>{r.months || "—"}</td>
                      <td className="min-w-56 text-sm">
                        {c.errors.map((e) => <div key={e} className="text-rose-700">✗ {e}</div>)}
                        {c.warnings.map((w) => <div key={w} className="text-amber-700">⚠ {w}</div>)}
                        {!c.errors.length && !c.warnings.length && <span className="text-emerald-700">✓ {t("جاهز")}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function Notice({ kind = "info", children }: { kind?: "info" | "warn" | "error" | "ok"; children: React.ReactNode }) {
  const c = {
    info: "border-blue-200 bg-blue-50 text-blue-900",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-rose-200 bg-rose-50 text-rose-900",
    ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
  }[kind];
  return <div className={`rounded-xl border px-4 py-3 text-sm ${c}`}>{children}</div>;
}

/** Drop the sheet line number before sending a row to the server. */
function strip({ line: _line, ...r }: Row): ImportRow {
  void _line;
  return r;
}
