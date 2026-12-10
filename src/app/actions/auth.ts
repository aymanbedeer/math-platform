"use server";
import { fail, flash, flashDeleted } from "@/lib/flash";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db, schema } from "@/db";
import { bindDevice, createSession, destroySession, getCurrent, getSettings } from "@/lib/auth";
import { mailConfigured, sendMail } from "@/lib/mail";
import { createResetToken, deleteResetToken, findValidReset, resetWaitSeconds, RESET_TTL_MINUTES, siteUrl } from "@/lib/password-reset";
import { splitBrand } from "@/components/brand";
import { whatsappLink } from "@/components/ui";
import { hashPassword, randomHex, verifyPassword } from "@/lib/crypto";
import { deleteFile, putFile } from "@/lib/storage";
import { AVATAR_MAX_BYTES, imageType } from "@/lib/avatar";
import { getI18n } from "@/i18n/server";

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

export type FormState = { error?: string; ok?: string } | undefined;

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const { t } = await getI18n();
  const username = String(form.get("username") || "").trim().toLowerCase();
  const password = String(form.get("password") || "");
  if (!username || !password) return { error: t("اكتب اسم المستخدم وكلمة المرور") };

  const [user] = await db.select().from(schema.users).where(eq(schema.users.username, username));
  if (!user) {
    await verifyPassword(password, "pbkdf2$100000$00$00"); // similar timing for unknown users
    return { error: t("اسم المستخدم أو كلمة المرور غير صحيحة") };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return { error: t("تم إيقاف المحاولات مؤقتًا بسبب كثرة الأخطاء. حاول بعد {m} دقيقة.", { m: LOCK_MINUTES }) };
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    const fails = user.failedLogins + 1;
    await db.update(schema.users).set(
      fails >= MAX_FAILS
        ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) }
        : { failedLogins: fails },
    ).where(eq(schema.users.id, user.id));
    return { error: t("اسم المستخدم أو كلمة المرور غير صحيحة") };
  }
  await db.update(schema.users).set({ failedLogins: 0, lockedUntil: null, lastSeenAt: new Date() })
    .where(eq(schema.users.id, user.id));
  if (!(await bindDevice(user))) {
    return { error: t("هذا الحساب مسجّل على جهاز آخر. لفتح المنصة من هذا الجهاز اطلب من الأستاذ إزالة الجهاز القديم.") };
  }
  await createSession(user);
  redirect(user.role === "teacher" ? "/t" : "/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export type ForgotState = {
  error?: string; ok?: string; noEmail?: boolean; whatsapp?: string;
  /** What the user typed, so the page can offer "send again". */
  id?: string;
  /** Seconds the emailed link stays valid, for the countdown. */
  validFor?: number;
  /** Seconds before another link can be requested. */
  waitFor?: number;
} | undefined;

/** Seconds before the "send again" button unlocks after a link is sent. */
const RESEND_AFTER = 60;

/** Teacher-side "forgot password" request (shown on the dashboard); one open request per username. */
async function notifyTeacher(username: string) {
  const [open] = await db.select().from(schema.passwordRequests)
    .where(and(eq(schema.passwordRequests.username, username), eq(schema.passwordRequests.handled, false)));
  if (!open) await db.insert(schema.passwordRequests).values({ username: username.slice(0, 64) });
}

/**
 * "Forgot password": the user types their username or the email on their profile. Each matching
 * account that has an email gets a single-use link that expires in RESET_TTL_MINUTES. An account
 * without an email is told to contact the teacher, and the teacher gets a request on the dashboard.
 */
export async function requestPasswordReset(_: ForgotState, form: FormData): Promise<ForgotState> {
  const { t, lang } = await getI18n();
  const id = String(form.get("username") || "").trim().toLowerCase().slice(0, 200);
  if (!id) return { error: t("اكتب اسم المستخدم أو البريد الإلكتروني") };
  const sent = { ok: t("إذا كان للحساب بريد إلكتروني مسجّل، فقد أرسلنا إليه رابطًا لتعيين كلمة مرور جديدة. الرابط صالح لمدة {m} دقيقة. إن لم يصلك خلال دقائق فافحص مجلد الرسائل غير المرغوب فيها (Spam) أو تواصل مع الأستاذ.", { m: RESET_TTL_MINUTES }) };

  const users = id.includes("@")
    ? (await db.select().from(schema.users).where(eq(sql`lower(${schema.users.email})`, id))).slice(0, 5)
    : await db.select().from(schema.users).where(eq(schema.users.username, id));
  if (users.length === 0) return { ...sent, id, validFor: RESET_TTL_MINUTES * 60, waitFor: RESEND_AFTER }; // same answer as success, so accounts can't be probed by email

  const settings = await getSettings();
  const withEmail = users.filter((u) => u.email);
  if (withEmail.length === 0 || !mailConfigured()) {
    await notifyTeacher(users[0].username);
    return {
      noEmail: true,
      whatsapp: settings.whatsapp ? whatsappLink(settings.whatsapp) : undefined,
      ok: withEmail.length === 0
        ? t("لا يوجد بريد إلكتروني مسجّل في حسابك، لذلك لا يمكن إرسال رابط. تواصل مع الأستاذ ليعطيك كلمة مرور جديدة، وقد أرسلنا له طلبك. بعد الدخول أضف بريدك من صفحة «حسابي».")
        : t("إرسال البريد غير مفعّل في المنصة حاليًا. أرسلنا طلبك للأستاذ وسيتواصل معك بكلمة مرور جديدة."),
    };
  }

  const base = siteUrl(await headers());
  const { main } = splitBrand(settings.platformName);
  let failed = "";
  let sentCount = 0;
  let wait = 0;
  for (const u of withEmail) {
    const w = await resetWaitSeconds(u.id);
    if (w > 0) { wait = Math.max(wait, w); continue; } // limit repeated requests
    const token = await createResetToken(u.id);
    const link = `${base}/reset/${token}`;
    try {
      await sendMail({ to: u.email!, fromName: main, ...resetEmail({ t, lang, name: u.fullName, username: u.username, link, platform: settings.platformName }) });
      sentCount++;
    } catch (e) {
      console.error("password reset email failed", e);
      await deleteResetToken(token); // a failed send must not use up the hourly limit
      // Short technical code (e.g. EAUTH = Gmail refused the app password) to help the teacher fix the setup.
      const err = e as { code?: string; responseCode?: number };
      failed = [err.code, err.responseCode].filter(Boolean).join(" ") || "ERROR";
    }
  }
  if (failed && !sentCount) {
    await notifyTeacher(withEmail[0].username);
    return { noEmail: true, whatsapp: settings.whatsapp ? whatsappLink(settings.whatsapp) : undefined, error: `${t("تعذّر إرسال البريد الآن. أرسلنا طلبك للأستاذ، ويمكنك المحاولة مرة أخرى لاحقًا.")} (${failed})` };
  }
  if (!sentCount && wait) {
    return { id, waitFor: wait, error: t("طلبت روابط كثيرة خلال ساعة. انتظر حتى ينتهي العدّاد ثم اطلب رابطًا جديدًا، أو استخدم آخر رابط وصلك.") };
  }
  return { ...sent, id, validFor: RESET_TTL_MINUTES * 60, waitFor: RESEND_AFTER };
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function resetEmail({ t, lang, name, username, link, platform }: {
  t: (ar: string, v?: Record<string, string | number>) => string; lang: string; name: string; username: string; link: string; platform: string;
}) {
  const dir = lang === "en" ? "ltr" : "rtl";
  const subject = t("إعادة تعيين كلمة المرور - {p}", { p: platform });
  const hello = t("مرحبًا {name}،", { name });
  const body = t("وصلنا طلب لتعيين كلمة مرور جديدة لحسابك ({u}). اضغط الزر لاختيار كلمة مرور جديدة. الرابط يعمل مرة واحدة فقط وينتهي بعد {m} دقيقة.", { u: username, m: RESET_TTL_MINUTES });
  const ignore = t("إذا لم تطلب ذلك فتجاهل هذه الرسالة، ولن تتغير كلمة المرور.");
  const button = t("تعيين كلمة مرور جديدة");
  const text = `${hello}\n\n${body}\n\n${link}\n\n${ignore}\n\n${platform}`;
  const html = `<!doctype html><html dir="${dir}" lang="${lang}"><body style="margin:0;background:#f1f2f4;font-family:Tahoma,Arial,sans-serif">
<div dir="${dir}" style="max-width:480px;margin:24px auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
<div style="background:#1f3a93;color:#fff;padding:18px 24px;font-size:18px;font-weight:bold">${esc(platform)}</div>
<div style="padding:24px;color:#0f172a;font-size:15px;line-height:1.8">
<p style="margin:0 0 12px">${esc(hello)}</p>
<p style="margin:0 0 20px">${esc(body)}</p>
<p style="text-align:center;margin:0 0 20px"><a href="${esc(link)}" style="display:inline-block;background:#1f3a93;color:#fff;text-decoration:none;padding:12px 28px;border-radius:12px;font-weight:bold">${esc(button)}</a></p>
<p style="margin:0 0 8px;font-size:12px;color:#64748b;direction:ltr;text-align:left;word-break:break-all">${esc(link)}</p>
<p style="margin:16px 0 0;font-size:13px;color:#64748b">${esc(ignore)}</p>
</div></div></body></html>`;
  return { subject, text, html };
}

/** Sets a new password from an emailed link. The link works once; every signed-in session is ended. */
export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const { t } = await getI18n();
  const token = String(form.get("token") || "");
  const newPw = String(form.get("new") || "");
  const confirm = String(form.get("confirm") || "");
  if (newPw.length < 6) return { error: t("كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل") };
  if (newPw !== confirm) return { error: t("كلمتا المرور غير متطابقتين") };
  const row = await findValidReset(token);
  if (!row) return { error: t("الرابط غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا.") };
  // Claim the token atomically so it can't be used twice.
  const claimed = await db.update(schema.passwordResets).set({ usedAt: new Date() })
    .where(and(eq(schema.passwordResets.id, row.reset.id), isNull(schema.passwordResets.usedAt)))
    .returning({ id: schema.passwordResets.id });
  if (claimed.length === 0) return { error: t("الرابط غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا.") };
  const now = new Date();
  await db.update(schema.users).set({
    passwordHash: await hashPassword(newPw), mustChangePassword: false, failedLogins: 0, lockedUntil: null,
  }).where(eq(schema.users.id, row.user.id));
  // Other links for this account stop working, and every device is signed out.
  await db.update(schema.passwordResets).set({ usedAt: now })
    .where(and(eq(schema.passwordResets.userId, row.user.id), isNull(schema.passwordResets.usedAt)));
  await db.update(schema.sessions).set({ revokedAt: now })
    .where(and(eq(schema.sessions.userId, row.user.id), isNull(schema.sessions.revokedAt)));
  await db.update(schema.passwordRequests).set({ handled: true }).where(eq(schema.passwordRequests.username, row.user.username));
  redirect("/login?reset=1");
}

export async function changeOwnPassword(_: FormState, form: FormData): Promise<FormState> {
  const { t } = await getI18n();
  const cur = await getCurrent();
  if (!cur) redirect("/login");
  const oldPw = String(form.get("old") || "");
  const newPw = String(form.get("new") || "");
  const confirm = String(form.get("confirm") || "");
  if (!(await verifyPassword(oldPw, cur.user.passwordHash))) return fail(t("كلمة المرور الحالية غير صحيحة"));
  if (newPw.length < 6) return fail(t("كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل"));
  if (newPw !== confirm) return fail(t("كلمتا المرور غير متطابقتين"));
  await db.update(schema.users).set({ passwordHash: await hashPassword(newPw), mustChangePassword: false })
    .where(eq(schema.users.id, cur.user.id));
  // Sign out every other device
  await db.update(schema.sessions).set({ revokedAt: new Date() })
    .where(and(eq(schema.sessions.userId, cur.user.id), ne(schema.sessions.id, cur.sessionId), isNull(schema.sessions.revokedAt)));
  await flash();
  return { ok: t("تم تغيير كلمة المرور") };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** A user edits their own profile: personal email and phone. The teacher can also change their own name. */
export async function updateProfile(_: FormState, form: FormData): Promise<FormState> {
  const { t } = await getI18n();
  const cur = await getCurrent();
  if (!cur) redirect("/login");
  const email = String(form.get("email") || "").trim().toLowerCase();
  const phone = String(form.get("phone") || "").trim();
  if (email && (email.length > 200 || !EMAIL_RE.test(email))) return fail(t("البريد الإلكتروني غير صحيح"));
  if (phone && !/^\+?[0-9 ]{7,20}$/.test(phone)) return fail(t("رقم الهاتف غير صحيح"));
  const patch: Partial<schema.User> = { email: email || null, phone: phone || null };
  if (cur.user.role === "teacher") {
    const fullName = String(form.get("fullName") || "").trim();
    if (!fullName || fullName.length > 100) return fail(t("اكتب الاسم"));
    patch.fullName = fullName;
  }
  await db.update(schema.users).set(patch).where(eq(schema.users.id, cur.user.id));
  revalidatePath("/", "layout");
  await flash();
  return { ok: t("تم حفظ بياناتك") };
}

/** Saves the signed-in user's profile photo (already cropped and shrunk in the browser). */
export async function setAvatar(form: FormData): Promise<FormState> {
  const { t } = await getI18n();
  const cur = await getCurrent();
  if (!cur) redirect("/login");
  const file = form.get("photo");
  if (!(file instanceof File) || !file.size) return fail(t("اختر صورة"));
  if (file.size > AVATAR_MAX_BYTES) return fail(t("الصورة كبيرة جدًا"));
  const data = await file.arrayBuffer();
  const type = imageType(new Uint8Array(data.slice(0, 16)));
  if (!type) return fail(t("الملف ليس صورة صالحة"));
  const key = `avatars/${cur.user.id}-${randomHex(8)}.${type.split("/")[1]}`;
  try {
    await putFile(key, data, type);
  } catch (e) {
    console.error("setAvatar", e);
    return fail(t("تعذّر رفع الملف: {reason}", { reason: e instanceof Error ? e.message : String(e) }));
  }
  await db.update(schema.users).set({ avatarKey: key }).where(eq(schema.users.id, cur.user.id));
  if (cur.user.avatarKey) await deleteFile(cur.user.avatarKey).catch(() => {});
  revalidatePath("/", "layout");
  await flash();
  return { ok: t("تم حفظ الصورة") };
}

export async function removeAvatar(): Promise<FormState> {
  const { t } = await getI18n();
  const cur = await getCurrent();
  if (!cur) redirect("/login");
  if (cur.user.avatarKey) {
    await db.update(schema.users).set({ avatarKey: null }).where(eq(schema.users.id, cur.user.id));
    await deleteFile(cur.user.avatarKey).catch(() => {});
  }
  revalidatePath("/", "layout");
  await flashDeleted();
  return { ok: t("تمت إزالة الصورة") };
}
