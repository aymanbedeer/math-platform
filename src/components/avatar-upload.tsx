"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { removeAvatar, setAvatar } from "@/app/actions/auth";
import { AVATAR_SIZE } from "@/lib/avatar";
import { useI18n } from "@/i18n/client";

/** Crops the picture to a centred square and shrinks it to AVATAR_SIZE px (WebP, or JPEG where WebP is unsupported). */
async function shrink(file: File): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    const url = URL.createObjectURL(file);
    el.onload = () => { URL.revokeObjectURL(url); resolve(el); };
    el.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
    el.src = url;
  });
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  if (!side) throw new Error("bad image");
  const out = Math.min(AVATAR_SIZE, side);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = out;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // transparent PNGs become white, not black, as JPEG
  ctx.fillRect(0, 0, out, out);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out);
  const blob = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  const webp = await blob("image/webp", 0.82);
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await blob("image/jpeg", 0.85);
  if (!jpeg) throw new Error("bad image");
  return jpeg;
}

export default function AvatarUpload({ src, name, hint }: { src: string | null; name: string; hint: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>();
  const [pending, start] = useTransition();
  const shown = preview ?? src;

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMsg(undefined);
    start(async () => {
      let small: Blob;
      try { small = await shrink(file); } catch { setMsg({ error: t("الملف ليس صورة صالحة") }); return; }
      const url = URL.createObjectURL(small);
      setPreview(url);
      const fd = new FormData();
      fd.append("photo", small, small.type === "image/webp" ? "photo.webp" : "photo.jpg");
      const res = await setAvatar(fd);
      setMsg(res ?? undefined);
      if (res?.error) setPreview(null);
      router.refresh();
    });
  };
  const remove = () => {
    if (!window.confirm(t("إزالة صورتك الشخصية؟"))) return;
    setMsg(undefined);
    start(async () => {
      const res = await removeAvatar();
      setPreview(null);
      setMsg(res ?? undefined);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      {shown
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={shown} alt={name} className="h-24 w-24 rounded-full bg-slate-100 object-cover ring-4 ring-slate-100" />
        : <span aria-hidden="true" className="inline-flex h-24 w-24 items-center justify-center rounded-full bg-blue-100 text-3xl font-bold text-blue-800 ring-4 ring-slate-100">{Array.from(name.trim())[0] ?? "?"}</span>}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? t("جارٍ...") : shown ? t("تغيير الصورة") : t("إضافة صورة")}
          </button>
          {shown && !pending && <button type="button" className="btn-light" onClick={remove}>{t("إزالة الصورة")}</button>}
        </div>
        <p className="muted text-xs">{hint}</p>
        {msg?.error && <p className="text-sm text-rose-700">{msg.error}</p>}
        {msg?.ok && <p className="text-sm text-emerald-700">{msg.ok}</p>}
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={pick} />
    </div>
  );
}
