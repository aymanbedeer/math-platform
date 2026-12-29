import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

/**
 * Keep-alive check: runs one tiny query so the free Supabase database counts as
 * active and is not paused after a week without visitors. Called every 4 hours by
 * .github/workflows/keep-alive.yml. Returns no data.
 */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
