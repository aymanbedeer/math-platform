import Link from "next/link";
import type { Metadata } from "next";
import { findValidReset } from "@/lib/password-reset";
import { getI18n } from "@/i18n/server";
import ResetForm from "./form";

// Keep the token out of the Referer header of any link on this page.
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t } = await getI18n();
  const row = await findValidReset(token);
  return (
    <div className="auth-bg">
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <div className="card space-y-4">
        <h1 className="h1">{t("تعيين كلمة مرور جديدة")}</h1>
        {row ? (
          <>
            <p className="muted">{t("الحساب: {u}", { u: row.user.username })}</p>
            <ResetForm token={token} />
          </>
        ) : (
          <>
            <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{t("الرابط غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا.")}</p>
            <Link href="/forgot" className="btn-primary block w-full text-center">{t("طلب رابط جديد")}</Link>
          </>
        )}
        <Link href="/login" className="block text-center text-sm text-blue-800 underline">{t("العودة لتسجيل الدخول")}</Link>
      </div>
    </main>
    </div>
  );
}
