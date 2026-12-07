import "server-only";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { randomHex, sha256 } from "./crypto";

export const RESET_TTL_MINUTES = 60;
/** At most this many reset emails per account per hour. */
export const RESET_MAX_PER_HOUR = 3;

/** Creates a single-use reset token for the user and returns the raw token (only its hash is stored). */
export async function createResetToken(userId: number) {
  const token = randomHex(32);
  await db.insert(schema.passwordResets).values({
    userId,
    tokenHash: await sha256(token),
    expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60_000),
  });
  return token;
}

export async function recentResetCount(userId: number) {
  return db.$count(schema.passwordResets, and(
    eq(schema.passwordResets.userId, userId),
    gt(schema.passwordResets.createdAt, new Date(Date.now() - 60 * 60_000)),
  ));
}

/** Seconds until the account may request another link (0 = now), counting the last hour's links. */
export async function resetWaitSeconds(userId: number) {
  const rows = await db.select({ at: schema.passwordResets.createdAt }).from(schema.passwordResets)
    .where(and(eq(schema.passwordResets.userId, userId), gt(schema.passwordResets.createdAt, new Date(Date.now() - 60 * 60_000))))
    .orderBy(asc(schema.passwordResets.createdAt));
  if (rows.length < RESET_MAX_PER_HOUR) return 0;
  return Math.max(1, Math.ceil((rows[rows.length - RESET_MAX_PER_HOUR].at.getTime() + 60 * 60_000 - Date.now()) / 1000));
}

/** Removes a link whose email could not be sent, so it does not count toward the hourly limit. */
export async function deleteResetToken(token: string) {
  await db.delete(schema.passwordResets).where(eq(schema.passwordResets.tokenHash, await sha256(token)));
}

/** The still-valid (unused, unexpired) reset row for a raw token, with its user. */
export async function findValidReset(token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const [row] = await db.select({ reset: schema.passwordResets, user: schema.users })
    .from(schema.passwordResets)
    .innerJoin(schema.users, eq(schema.users.id, schema.passwordResets.userId))
    .where(and(
      eq(schema.passwordResets.tokenHash, await sha256(token)),
      isNull(schema.passwordResets.usedAt),
      gt(schema.passwordResets.expiresAt, new Date()),
    ));
  return row ?? null;
}

/** Public base URL of the site, for links in emails. */
export function siteUrl(h: Headers) {
  const env = process.env.APP_URL || process.env.URL;
  if (env) return env.replace(/\/+$/, "");
  const host = h.get("x-forwarded-host") || h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
