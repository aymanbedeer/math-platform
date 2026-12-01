"use client";
import { useActionState } from "react";
import { resetPassword } from "@/app/actions/auth";
import { SubmitButton } from "@/components/client";
import { useI18n } from "@/i18n/client";

export default function ResetForm({ token }: { token: string }) {
  const { t } = useI18n();
  const [state, action] = useActionState(resetPassword, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <input name="new" type="password" className="input" placeholder={t("كلمة المرور الجديدة (6 أحرف على الأقل)")} dir="ltr" autoComplete="new-password" minLength={6} required />
      <input name="confirm" type="password" className="input" placeholder={t("تأكيد كلمة المرور الجديدة")} dir="ltr" autoComplete="new-password" minLength={6} required />
      {state?.error && <p className="text-sm text-rose-700">{state.error}</p>}
      <SubmitButton className="btn-primary w-full">{t("حفظ كلمة المرور")}</SubmitButton>
    </form>
  );
}
