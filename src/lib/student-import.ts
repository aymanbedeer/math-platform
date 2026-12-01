import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { EN } from "@/i18n/en";
import type { T } from "@/i18n/core";
import { getGrades, getGroups } from "./grades";
import { MAX_IMPORT_ROWS, normText, type ImportRow } from "./import-columns";

export type CheckedRow = {
  errors: string[];
  warnings: string[];
  gradeId: number | null;
  groupId: number | null;
  /** Names as stored on the platform (for showing the matched grade/group). */
  gradeName: string;
  groupName: string;
  /** Cleaned values ready to save ("" = not given). */
  username: string;
  parentPhone: string;
  phone: string;
  email: string;
  months: number;
  amount: number | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[a-z0-9._-]{3,30}$/;

/** Keep a leading "+" and the digits (Arabic-Indic digits are converted). "" if empty, null if invalid. */
export function cleanPhone(raw: string): string | null {
  const s = raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).trim();
  if (!s) return "";
  if (/[^0-9+\s\-().]/.test(s)) return null;
  const plus = s.startsWith("+") || s.startsWith("00");
  const digits = s.replace(/\D/g, "").replace(/^00/, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return (plus ? "+" : "") + digits;
}

const toInt = (raw: string) => {
  const s = raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[,\s]/g, "");
  return /^\d+(\.0+)?$/.test(s) ? parseInt(s, 10) : NaN;
};

/**
 * Check every row of an import against the database: grade and group names, usernames
 * (taken, or repeated in the file), email/phone format, payment months. Errors block a row;
 * warnings (for example a student with the same name already in that grade) do not.
 */
export async function checkRows(rows: ImportRow[], t: T): Promise<CheckedRow[]> {
  const grades = await getGrades();
  const groups = await getGroups();
  const gradeKeys = new Map<string, number>();
  grades.forEach((g, i) => {
    for (const name of [g.name, EN[g.name] ?? ""]) {
      const n = normText(name);
      if (!n) continue;
      gradeKeys.set(n, g.id);
      gradeKeys.set(n.replace(/^الصف/, ""), g.id);
    }
    gradeKeys.set(String(i + 1), g.id);
  });
  const findGrade = (raw: string) => {
    const n = normText(raw);
    return gradeKeys.get(n) ?? gradeKeys.get(n.replace(/^الصف/, "")) ?? null;
  };
  const findGroup = (raw: string, gradeId: number) => {
    const n = normText(raw).replace(/^(المجموعه|مجموعه|group)/, "");
    return groups.find((g) => g.gradeId === gradeId && (normText(g.name) === normText(raw) || normText(g.name).replace(/^(المجموعه|مجموعه|group)/, "") === n))?.id ?? null;
  };

  const wanted = rows.map((r) => r.username.trim().toLowerCase()).filter(Boolean);
  const taken = new Set(wanted.length
    ? (await db.select({ u: schema.users.username }).from(schema.users).where(inArray(schema.users.username, wanted))).map((r) => r.u)
    : []);
  const existing = new Set((await db.select({ n: schema.users.fullName, g: schema.users.grade }).from(schema.users)
    .where(eq(schema.users.role, "student"))).map((r) => `${r.g}|${normText(r.n)}`));
  const seenUser = new Set<string>();
  const seenName = new Set<string>();

  return rows.slice(0, MAX_IMPORT_ROWS).map((r) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const fullName = r.fullName.trim();
    if (!fullName) errors.push(t("اسم الطالب فارغ"));
    else if (fullName.length > 120) errors.push(t("الاسم طويل جدًا"));

    let gradeId: number | null = null;
    if (!r.grade.trim()) errors.push(t("الصف فارغ"));
    else {
      gradeId = findGrade(r.grade);
      if (!gradeId) errors.push(t("الصف «{g}» غير موجود في المنصة", { g: r.grade }));
    }

    let groupId: number | null = null;
    if (r.group.trim() && gradeId) {
      groupId = findGroup(r.group, gradeId);
      if (!groupId) errors.push(t("المجموعة «{g}» غير موجودة في هذا الصف", { g: r.group }));
    }

    let username = r.username.trim().toLowerCase();
    if (username) {
      if (!USERNAME_RE.test(username)) errors.push(t("اسم المستخدم «{u}» غير صالح: حروف إنجليزية وأرقام فقط (3 أحرف على الأقل)", { u: r.username }));
      else if (taken.has(username)) errors.push(t("اسم المستخدم {u} مستخدم بالفعل", { u: username }));
      else if (seenUser.has(username)) errors.push(t("اسم المستخدم {u} مكرر في الملف", { u: username }));
      seenUser.add(username);
    } else username = "";

    if (r.password && r.password.length < 6) errors.push(t("كلمة المرور يجب أن تكون 6 أحرف على الأقل"));
    if (r.password.length > 100) errors.push(t("كلمة المرور طويلة جدًا"));

    const parentPhone = cleanPhone(r.parentPhone);
    if (parentPhone === null) errors.push(t("رقم ولي الأمر غير صحيح"));
    const phone = cleanPhone(r.phone);
    if (phone === null) errors.push(t("رقم الطالب غير صحيح"));

    const email = r.email.trim().toLowerCase();
    if (email && (email.length > 200 || !EMAIL_RE.test(email))) errors.push(t("البريد الإلكتروني غير صحيح"));

    let months = 0;
    if (r.months.trim()) {
      months = toInt(r.months);
      if (!(months >= 0 && months <= 12)) { errors.push(t("الأشهر المدفوعة يجب أن تكون رقمًا من 0 إلى 12")); months = 0; }
    }
    let amount: number | null = null;
    if (r.amount.trim()) {
      amount = toInt(r.amount);
      if (!(amount >= 0)) { errors.push(t("المبلغ يجب أن يكون رقمًا")); amount = null; }
    }

    if (fullName && gradeId) {
      const key = `${gradeId}|${normText(fullName)}`;
      if (existing.has(key)) warnings.push(t("يوجد طالب بنفس الاسم في هذا الصف"));
      else if (seenName.has(key)) warnings.push(t("الاسم مكرر في الملف"));
      seenName.add(key);
    }
    const gradeName = grades.find((g) => g.id === gradeId)?.name ?? "";
    const groupName = groups.find((g) => g.id === groupId)?.name ?? "";
    return { errors, warnings, gradeId, groupId, gradeName, groupName, username, parentPhone: parentPhone ?? "", phone: phone ?? "", email, months, amount };
  });
}
