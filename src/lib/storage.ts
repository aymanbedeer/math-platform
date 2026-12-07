// File storage. "local" keeps files in ./uploads (development);
// "supabase" uses a private Supabase Storage bucket (production, free tier).
import { randomHex } from "./crypto";

const driver = process.env.STORAGE_DRIVER || "local";

function supa(path: string) {
  const base = process.env.SUPABASE_URL!.trim().replace(/\/$/, "");
  return `${base}/storage/v1/object/${bucketName()}/${path}`;
}
function supaHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  // Legacy service_role keys are JWTs ("eyJ...") and go in both headers. New
  // secret keys ("sb_secret_...") are not JWTs: Storage rejects them in the
  // Authorization header, so they are sent in apikey only.
  if (key.startsWith("eyJ")) return { Authorization: `Bearer ${key}`, apikey: key, ...extra };
  return { apikey: key, ...extra };
}

function bucketName() {
  return (process.env.SUPABASE_BUCKET || "lesson-files").trim();
}

// The bucket is created automatically (private) when it is missing, e.g. after
// moving to a new Supabase project.
let bucketChecked = false;
async function ensureBucket() {
  if (bucketChecked) return;
  const base = process.env.SUPABASE_URL!.trim().replace(/\/$/, "");
  const name = bucketName();
  const r = await fetch(`${base}/storage/v1/bucket`, {
    method: "POST",
    headers: supaHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ id: name, name, public: false }),
  });
  if (r.ok || /already exists|Duplicate/i.test(await r.text())) bucketChecked = true;
}

// Clear hint for the most common setup mistake: a key from another project.
function storageError(status: number, body: string) {
  const hint = status === 401 || status === 403
    ? " (SUPABASE_SERVICE_ROLE_KEY in Netlify must be the secret key of the same Supabase project as SUPABASE_URL)"
    : "";
  return new Error(`Storage ${status}: ${body.slice(0, 200)}${hint}`);
}

function isMissingBucket(status: number, body: string) {
  return (status === 404 || status === 400) && /bucket not found/i.test(body);
}

export function newKey(ext: string) {
  return `${new Date().toISOString().slice(0, 7)}/${randomHex(12)}.${ext}`;
}

export async function putFile(key: string, data: ArrayBuffer, contentType: string) {
  if (driver === "supabase") {
    const send = () => fetch(supa(key), {
      method: "POST",
      headers: supaHeaders({ "Content-Type": contentType, "x-upsert": "true" }),
      body: data,
    });
    let r = await send();
    if (!r.ok) {
      let body = await r.text();
      if (isMissingBucket(r.status, body)) {
        await ensureBucket();
        r = await send();
        body = r.ok ? "" : await r.text();
      }
      if (!r.ok) throw storageError(r.status, body);
    }
    return;
  }
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const full = path.join(process.cwd(), "uploads", key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, Buffer.from(data));
}

export async function getFile(key: string): Promise<ArrayBuffer | null> {
  if (driver === "supabase") {
    const r = await fetch(supa(key), { headers: supaHeaders() });
    if (!r.ok) return null;
    return r.arrayBuffer();
  }
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  try {
    const b = await fs.readFile(path.join(process.cwd(), "uploads", key));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  } catch {
    return null;
  }
}

export async function deleteFile(key: string) {
  if (driver === "supabase") {
    await fetch(supa(key), { method: "DELETE", headers: supaHeaders() });
    return;
  }
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  await fs.rm(path.join(process.cwd(), "uploads", key), { force: true });
}

// Direct browser-to-storage upload. Netlify functions reject request bodies over
// about 6 MB, so large PDFs must not pass through a server action. Returns null
// for the local driver (development), where the server action path is used.
export function usesDirectUpload() {
  return driver === "supabase";
}

export async function signedUploadUrl(key: string): Promise<string> {
  const base = process.env.SUPABASE_URL!.trim().replace(/\/$/, "");
  const sign = () => fetch(`${base}/storage/v1/object/upload/sign/${bucketName()}/${key}`, {
    method: "POST",
    headers: supaHeaders({ "Content-Type": "application/json" }),
    body: "{}",
  });
  let r = await sign();
  if (!r.ok) {
    let body = await r.text();
    if (isMissingBucket(r.status, body)) {
      await ensureBucket();
      r = await sign();
      body = r.ok ? "" : await r.text();
    }
    if (!r.ok) throw storageError(r.status, body);
  }
  const { url } = (await r.json()) as { url: string };
  return `${base}/storage/v1${url}`;
}

// First bytes and total size of a stored file, or null if it does not exist.
export async function fileHead(key: string): Promise<{ head: string; size: number } | null> {
  if (driver !== "supabase") {
    const buf = await getFile(key);
    return buf ? { head: new TextDecoder().decode(buf.slice(0, 5)), size: buf.byteLength } : null;
  }
  const r = await fetch(supa(key), { headers: supaHeaders({ Range: "bytes=0-4" }) });
  if (!r.ok) return null;
  const head = new TextDecoder().decode((await r.arrayBuffer()).slice(0, 5));
  const range = r.headers.get("content-range"); // "bytes 0-4/12345"
  const size = Number(range?.split("/")[1] ?? r.headers.get("content-length") ?? 0);
  return { head, size };
}
