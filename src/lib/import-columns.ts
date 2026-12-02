import { EN } from "@/i18n/en";

// Columns of the student import file. Shared by the browser (reading the file) and the server (checking rows).

export type ImportRow = {
  fullName: string;
  grade: string;
  group: string;
  parentPhone: string;
  phone: string;
  email: string;
  username: string;
  password: string;
  months: string;
  amount: string;
};

export type ImportField = keyof ImportRow;

/** Template columns in order: field, Arabic header (also the i18n key), required. */
export const IMPORT_COLUMNS: { field: ImportField; ar: string; required?: boolean }[] = [
  { field: "fullName", ar: "اسم الطالب", required: true },
  { field: "grade", ar: "الصف", required: true },
  { field: "group", ar: "المجموعة" },
  { field: "parentPhone", ar: "رقم الهاتف" },
  { field: "phone", ar: "رقم الطالب" },
  { field: "email", ar: "البريد الإلكتروني" },
  { field: "username", ar: "اسم المستخدم" },
  { field: "password", ar: "كلمة المرور" },
  { field: "months", ar: "الأشهر المدفوعة" },
  { field: "amount", ar: "المبلغ المدفوع" },
];

/** Lower-case, drop Arabic diacritics/tatweel, unify alef/yaa/taa marbuta, keep only letters and digits. */
export function normText(s: string) {
  return s.toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[^\p{L}\p{N}]/gu, "");
}

// Accepted header spellings (Arabic and English), compared after normText.
const ALIASES: Record<ImportField, string[]> = {
  fullName: ["اسم الطالب", "الاسم", "الاسم الكامل", "الاسم الرباعي", "الاسم الثلاثي", "اسم", "name", "full name", "student name", "student"],
  grade: ["الصف", "الصف الدراسي", "المرحلة", "grade", "class", "year", "level"],
  group: ["المجموعة", "مجموعة", "group"],
  parentPhone: ["رقم الهاتف", "الهاتف", "الجوال", "رقم الجوال", "phone", "phone number", "mobile", "رقم ولي الأمر", "هاتف ولي الأمر", "جوال ولي الأمر", "ولي الأمر", "parent phone", "parent", "parent mobile", "guardian phone"],
  phone: ["رقم الطالب", "هاتف الطالب", "جوال الطالب", "student phone", "student mobile"],
  email: ["البريد الإلكتروني", "البريد", "الإيميل", "الايميل", "email", "e-mail", "mail"],
  username: ["اسم المستخدم", "المستخدم", "username", "user name", "user", "login"],
  password: ["كلمة المرور", "كلمة السر", "الرقم السري", "password", "pass"],
  months: ["الأشهر المدفوعة", "أشهر مدفوعة", "الأشهر", "عدد الأشهر", "months", "paid months", "months paid"],
  amount: ["المبلغ المدفوع", "المبلغ", "المدفوع", "amount", "paid", "amount paid"],
};
const ALIAS_LOOKUP = new Map<string, ImportField>();
for (const [field, list] of Object.entries(ALIASES) as [ImportField, string[]][]) {
  for (const a of list) ALIAS_LOOKUP.set(normText(a), field);
}
// The template's own headers in English.
for (const c of IMPORT_COLUMNS) if (EN[c.ar]) ALIAS_LOOKUP.set(normText(EN[c.ar]), c.field);

/** Map a header cell to a field; ignores "*", "(optional)" and similar notes. */
export function headerField(cell: string): ImportField | null {
  const clean = cell.replace(/\(.*?\)|（.*?）|\*/g, "");
  return ALIAS_LOOKUP.get(normText(clean)) ?? null;
}

export const MAX_IMPORT_ROWS = 500;

/**
 * Find the header row (within the first 10 rows) and turn the rows below it into ImportRows.
 * Returns the sheet row number of each record (1-based, as Excel shows it) for error messages.
 */
export function gridToRows(grid: string[][]): { rows: (ImportRow & { line: number })[]; missing: ImportField[] } {
  let headerAt = -1;
  let map: (ImportField | null)[] = [];
  for (let i = 0; i < Math.min(grid.length, 10); i++) {
    const m = (grid[i] ?? []).map(headerField);
    if (m.includes("fullName")) { headerAt = i; map = m; break; }
  }
  if (headerAt < 0) return { rows: [], missing: ["fullName"] };
  const missing = IMPORT_COLUMNS.filter((c) => c.required && !map.includes(c.field)).map((c) => c.field);
  const rows: (ImportRow & { line: number })[] = [];
  for (let i = headerAt + 1; i < grid.length; i++) {
    const cells = grid[i] ?? [];
    if (!cells.some((c) => c && c.trim())) continue;
    const r: ImportRow = { fullName: "", grade: "", group: "", parentPhone: "", phone: "", email: "", username: "", password: "", months: "", amount: "" };
    map.forEach((f, ci) => { if (f && !r[f]) r[f] = (cells[ci] ?? "").trim(); });
    rows.push({ ...r, line: i + 1 });
  }
  return { rows, missing };
}

/** Rows coming from the browser: keep only known fields, as short strings. */
export function sanitizeRows(rows: unknown): ImportRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, MAX_IMPORT_ROWS).map((r) => {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    return Object.fromEntries(IMPORT_COLUMNS.map((c) => [c.field, String(o[c.field] ?? "").slice(0, 300)])) as ImportRow;
  });
}
