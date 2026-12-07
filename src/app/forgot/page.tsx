"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { requestPasswordReset } from "@/app/actions/auth";
import { SubmitButton } from "@/components/client";
import { useI18n } from "@/i18n/client";

/** Counts down from `seconds` (restarts when `key` changes) and returns what is left. */
function useCountdown(seconds: number | undefined, key: unknown) {
  const [left, setLeft] = useState(seconds ?? 0);
  useEffect(() => {
    if (!seconds) { setLeft(0); return; }
    const end = Date.now() + seconds * 1000;
    setLeft(seconds);
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (!s) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [seconds, key]);
  return left;
}

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function ForgotPage() {
  const { t } = useI18n();
  const [state, action] = useActionState(requestPasswordReset, undefined);
  const done = state?.ok || state?.noEmail || state?.waitFor;
  const valid = useCountdown(state?.validFor, state);
  const wait = useCountdown(state?.waitFor, state);
  return (
    <div className="auth-bg">
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <div className="card space-y-4">
        <h1 className="h1">{t("نسيت كلمة المرور")}</h1>
        {done ? (
          <>
            {state?.ok && (
              <p className={`rounded-xl p-3 text-sm ${state.noEmail ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>{state.ok}</p>
            )}
            {state?.error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{state.error}</p>}
            {state?.validFor ? (
              <div className="rounded-xl border border-slate-200 p-3 text-center">
                <div className="text-sm text-slate-500">{valid > 0 ? t("الرابط صالح لمدة") : t("انتهت صلاحية الرابط. اطلب رابطًا جديدًا.")}</div>
                {valid > 0 && <div className="text-3xl font-bold tabular-nums text-blue-900" dir="ltr">{mmss(valid)}</div>}
              </div>
            ) : null}
            {state?.id && !state.noEmail && (
              <form action={action}>
                <input type="hidden" name="username" value={state.id} />
                {wait > 0 ? (
                  <button type="button" disabled className="btn-light w-full opacity-70">
                    {t("إعادة الإرسال بعد")} <span dir="ltr" className="tabular-nums">{mmss(wait)}</span>
                  </button>
                ) : (
                  <SubmitButton className="btn-light w-full">{t("لم يصلني البريد، أرسل مرة أخرى")}</SubmitButton>
                )}
              </form>
            )}
            {state?.noEmail && state.whatsapp && (
              <a href={state.whatsapp} target="_blank" rel="noopener noreferrer" className="btn-primary block w-full text-center">
                {t("تواصل مع الأستاذ على واتساب")}
              </a>
            )}
          </>
        ) : (
          <>
            <p className="muted">{t("اكتب اسم المستخدم أو البريد الإلكتروني المسجّل في حسابك، وسنرسل إلى بريدك رابطًا لتعيين كلمة مرور جديدة.")}</p>
            <form action={action} className="space-y-4">
              <input name="username" className="input" placeholder={t("اسم المستخدم أو البريد الإلكتروني")} dir="ltr" autoCapitalize="none" autoComplete="username" required />
              {state?.error && <p className="text-sm text-rose-700">{state.error}</p>}
              <SubmitButton className="btn-primary w-full">{t("إرسال رابط إعادة التعيين")}</SubmitButton>
            </form>
          </>
        )}
        <Link href="/login" className="block text-center text-sm text-blue-800 underline">{t("العودة لتسجيل الدخول")}</Link>
      </div>
    </main>
    </div>
  );
}
