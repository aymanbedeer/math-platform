"use client";
import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "@/app/actions/auth";
import { SubmitButton } from "@/components/client";
import { useI18n } from "@/i18n/client";

export default function ForgotPage() {
  const { t } = useI18n();
  const [state, action] = useActionState(requestPasswordReset, undefined);
  const done = state?.ok || state?.noEmail;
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
