// Profile photos. The browser crops and shrinks the picture to AVATAR_SIZE px
// (WebP, ~10-30 KB) before upload, so storage and bandwidth stay tiny.
export const AVATAR_SIZE = 256;
export const AVATAR_MAX_BYTES = 300 * 1024;

/** Image type from the first bytes, or null if it is not a JPEG, PNG or WebP. */
export function imageType(b: Uint8Array): "image/webp" | "image/jpeg" | "image/png" | null {
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
    && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  return null;
}

/** Address of a user's photo; the key in the query makes each new photo a new URL (safe to cache forever). */
export function avatarUrl(u: { id: number; avatarKey: string | null }) {
  return u.avatarKey ? `/api/avatar/${u.id}?v=${encodeURIComponent(u.avatarKey.split("/").pop()!.split(".")[0])}` : null;
}
