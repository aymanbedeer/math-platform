"use client";
import { useEffect } from "react";
import { CopyButton } from "./client";
import { WhatsAppSend, credentialsText } from "./credentials";
import { useI18n } from "@/i18n/client";
import { saveBlob, writeXlsx } from "@/lib/sheet";

export type CredRow = { key: string | number; fullName: string; grade: string; group: string; phone?: string | null; username: string; password: string };

/**
 * Login details of several students, shown once after they are created or their passwords are reset:
 * a table with each username and password, plus Excel download, copy as text, print, and WhatsApp per student.
 * Passwords are stored encrypted, so the page warns before it is left.
 */
export function CredentialsList({ rows, loginUrl, fileName = "student-logins.xlsx" }: { rows: CredRow[]; loginUrl: string; fileName?: string }) {
  const { t, lang } = useI18n();

  useEffect(() => {
    if (!rows.length) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [rows.length]);

  const msg = (r: CredRow) => credentialsText(t, { name: r.fullName, username: r.username, password: r.password, loginUrl });
  const allText = rows.map(msg).join("\n\n");

  function download() {
    const head = [t("اسم الطالب"), t("الصف"), t("المجموعة"), t("اسم المستخدم"), t("كلمة المرور"), t("رابط الدخول")];
    saveBlob(writeXlsx([{
      name: t("بيانات الدخول"), rtl: lang === "ar", widths: [28, 18, 16, 16, 16, 40],
      rows: [head, ...rows.map((r) => [r.fullName, r.grade, r.group, r.username, r.password, loginUrl])],
    }]), fileName);
  }

  return (
    <div className="card space-y-3">
      <p className="text-sm font-semibold text-emerald-900">{t("نزّل بيانات الدخول الآن وسلّمها للطلاب. لن تظهر كلمات المرور مرة أخرى.")}</p>
      <div className="flex flex-wrap gap-2 print:hidden">
        <button type="button" className="btn-primary" onClick={download}>{t("تنزيل بيانات الدخول (Excel)")}</button>
        <CopyButton text={allText} label={t("نسخ كل البيانات كنص")} />
        <button type="button" className="btn-light" onClick={() => window.print()}>{t("طباعة")}</button>
      </div>
      <ul className="divide-y divide-slate-100 sm:hidden print:hidden">
        {rows.map((r) => (
          <li key={r.key} className="space-y-1.5 py-3">
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <p className="font-semibold">{r.fullName}</p>
                <p className="muted">{r.grade}{r.group ? ` · ${r.group}` : ""}</p>
              </div>
              {r.phone && <WhatsAppSend small phone={r.phone} text={msg(r)} />}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <dt className="text-slate-600">{t("اسم المستخدم")}</dt><dd dir="ltr" className="text-end font-mono font-bold">{r.username}</dd>
              <dt className="text-slate-600">{t("كلمة المرور")}</dt><dd dir="ltr" className="text-end font-mono font-bold">{r.password}</dd>
            </dl>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block print:block">
        <table className="tbl">
          <thead><tr><th>{t("اسم الطالب")}</th><th>{t("الصف")}</th><th>{t("المجموعة")}</th><th>{t("اسم المستخدم")}</th><th>{t("كلمة المرور")}</th><th className="print:hidden">{t("واتساب")}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="font-semibold">{r.fullName}</td><td className="whitespace-nowrap">{r.grade}</td><td>{r.group || "—"}</td>
                <td dir="ltr" className="text-end font-mono">{r.username}</td><td dir="ltr" className="text-end font-mono">{r.password}</td>
                <td className="print:hidden">{r.phone ? <WhatsAppSend small phone={r.phone} text={msg(r)} /> : <span className="muted">{t("لا يوجد رقم")}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
