import "server-only";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getI18n } from "@/i18n/server";

/** Cookie that carries a one-time "saved" / "error" message from a server action to the next page render. */
export const FLASH_COOKIE = "flash";
export type Flash = { id: string; kind: "ok" | "error"; text: string };

/**
 * Show the global message box after this server action finishes.
 * Default text: "تم حفظ البيانات" (ok) or "تعذّر حفظ البيانات" (error).
 */
export async function flash(kind: "ok" | "error" = "ok", text?: string) {
  const { t } = await getI18n();
  const msg = text ?? (kind === "ok" ? t("تم حفظ البيانات") : t("تعذّر حفظ البيانات"));
  const value: Flash = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, kind, text: msg };
  (await cookies()).set(FLASH_COOKIE, encodeURIComponent(JSON.stringify(value)), { path: "/", maxAge: 60, sameSite: "lax" });
  // Makes the action's response re-render the root layout, which reads the cookie and shows the box.
  revalidatePath("/", "layout");
}

/** Shorthand for delete actions. */
export async function flashDeleted() {
  const { t } = await getI18n();
  await flash("ok", t("تم الحذف"));
}

export async function readFlash(): Promise<Flash | null> {
  const raw = (await cookies()).get(FLASH_COOKIE)?.value;
  if (!raw) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw));
    return v && typeof v.text === "string" && typeof v.id === "string" ? { id: v.id, kind: v.kind === "error" ? "error" : "ok", text: v.text } : null;
  } catch {
    return null;
  }
}

/** Shows the error box and returns the same message for the form's inline error. */
export async function fail(error: string): Promise<{ error: string }> {
  await flash("error", error);
  return { error };
}
