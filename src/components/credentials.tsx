"use client";
import { CopyButton } from "./client";
import { useI18n } from "@/i18n/client";
import { whatsappLink } from "@/lib/whatsapp";

type T = (s: string, v?: Record<string, string | number>) => string;

// The message the teacher copies or sends on WhatsApp.
export function credentialsText(t: T, c: { name?: string; username: string; password: string; loginUrl: string }) {
  return t("بيانات دخول {name} على المنصة:\nالرابط: {url}\nاسم المستخدم: {username}\nكلمة المرور: {password}",
    { name: c.name ?? "", url: c.loginUrl, username: c.username, password: c.password });
}

export function WhatsAppSend({ phone, text, small }: { phone?: string | null; text: string; small?: boolean }) {
  const { t } = useI18n();
  return (
    <a href={whatsappLink(phone, text)} target="_blank" rel="noopener noreferrer"
      className={`btn inline-flex items-center gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700 ${small ? "px-2.5 py-1 text-xs" : ""}`}>
      <svg viewBox="0 0 24 24" className={small ? "h-3.5 w-3.5" : "h-4 w-4"} fill="currentColor" aria-hidden="true">
        <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
      </svg>
      {t("إرسال عبر واتساب")}
    </a>
  );
}

export function Credentials({ name, username, password, loginUrl, phone }: {
  name?: string; username: string; password: string; loginUrl: string; phone?: string | null;
}) {
  const { t } = useI18n();
  const text = credentialsText(t, { name, username, password, loginUrl });
  return (
    <div className="rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50 p-4">
      <p className="mb-2 text-sm font-semibold text-emerald-900">{t("انسخ البيانات الآن وسلّمها للطالب. لن تظهر كلمة المرور مرة أخرى.")}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-slate-600">{t("اسم المستخدم")}</dt><dd dir="ltr" className="text-end font-mono font-bold">{username}</dd>
        <dt className="text-slate-600">{t("كلمة المرور")}</dt><dd dir="ltr" className="text-end font-mono font-bold">{password}</dd>
      </dl>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <WhatsAppSend phone={phone} text={text} />
        <CopyButton text={text} label={t("نسخ رسالة البيانات")} />
      </div>
      <p className="muted mt-2">
        {phone
          ? <>{t("تُرسل إلى رقم الهاتف المسجّل:")} <span dir="ltr" className="font-mono">{phone}</span></>
          : t("لا يوجد رقم هاتف مسجّل لهذا الطالب، ستختار جهة الاتصال داخل واتساب.")}
      </p>
    </div>
  );
}
