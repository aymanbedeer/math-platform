import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCurrent } from "@/lib/auth";
import { getFile } from "@/lib/storage";
import { imageType } from "@/lib/avatar";

const deny = (status = 403) => new Response(null, { status });

// A user sees their own photo; the teacher sees everyone's; everyone may see the teacher's.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const cur = await getCurrent();
  if (!cur) return deny(401);
  const [u] = await db.select({ role: schema.users.role, avatarKey: schema.users.avatarKey })
    .from(schema.users).where(eq(schema.users.id, id));
  if (!u?.avatarKey) return deny(404);
  if (cur.user.id !== id && cur.user.role !== "teacher" && u.role !== "teacher") return deny();
  const data = await getFile(u.avatarKey);
  if (!data) return deny(404);
  return new Response(data, {
    headers: {
      "Content-Type": imageType(new Uint8Array(data.slice(0, 16))) ?? "application/octet-stream",
      // The URL changes with every new photo, so the browser may keep it.
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
