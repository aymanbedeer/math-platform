"use client";
import { toast } from "@/components/toaster";
import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addLink, addVideo, finishPdfUpload, startPdfUpload, uploadPdf, type MsgState } from "@/app/actions/teacher";
import { SubmitButton } from "@/components/client";
import { useI18n } from "@/i18n/client";

function Msg({ s }: { s: MsgState }) {
  if (s?.error) return <p className="text-sm text-rose-700">{s.error}</p>;
  if (s?.ok) return <p className="text-sm text-emerald-700">{s.ok}</p>;
  return null;
}

export function AddVideo({ lessonId, position }: { lessonId: number; position: number }) {
  const { t } = useI18n();
  const [s, action] = useActionState(addVideo.bind(null, lessonId), undefined);
  return (
    <form action={action} className="card space-y-2">
      <h3 className="font-bold">{t("إضافة فيديو")}</h3>
      <p className="muted">{t("ارفع الفيديو على YouTube كـ «غير مُدرج» (Unlisted)، ثم الصق الرابط هنا.")}</p>
      <input name="url" className="input" dir="ltr" placeholder="https://youtu.be/..." required />
      <input name="title" className="input" placeholder={t("العنوان (اختياري)")} />
      <input type="hidden" name="position" value={position} />
      <Msg s={s} />
      <SubmitButton>{t("إضافة الفيديو")}</SubmitButton>
    </form>
  );
}

export function AddLink({ lessonId, position }: { lessonId: number; position: number }) {
  const { t } = useI18n();
  const [s, action] = useActionState(addLink.bind(null, lessonId), undefined);
  return (
    <form action={action} className="card space-y-2">
      <h3 className="font-bold">{t("رابط خارجي")}</h3>
      <p className="muted">{t("مثل اختبار Google Forms.")}</p>
      <input name="url" className="input" dir="ltr" placeholder="https://forms.gle/..." required />
      <input name="title" className="input" placeholder={t("العنوان، مثل: اختبار الدرس")} />
      <input type="hidden" name="position" value={position} />
      <Msg s={s} />
      <SubmitButton>{t("إضافة الرابط")}</SubmitButton>
    </form>
  );
}

export function PdfDrop({ lessonId, position }: { lessonId: number; position: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const [s, setS] = useState<MsgState>(undefined);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [names, setNames] = useState<string[]>([]);
  const [over, setOver] = useState(false);

  // Files go straight from the browser to storage (the server only signs the
  // upload and checks the result), so large PDFs are not limited by the host.
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const files = Array.from(input.current?.files ?? []).filter((f) => f.size > 0);
    const allowDownload = (form.elements.namedItem("allowDownload") as HTMLInputElement).checked;
    setBusy(true);
    setS(undefined);
    try {
      const start = await startPdfUpload(lessonId, files.map((f) => ({ name: f.name, size: f.size })));
      let result: MsgState;
      if (start.error) {
        result = { error: start.error };
      } else if (!start.direct) {
        result = await uploadPdf(lessonId, undefined, new FormData(form));
      } else {
        const items = start.items!;
        for (let i = 0; i < items.length; i++) {
          const r = await fetch(items[i].url, {
            method: "PUT",
            headers: { "Content-Type": "application/pdf", "x-upsert": "true" },
            body: files[i],
          });
          if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
        }
        result = await finishPdfUpload(lessonId, items.map(({ name, key }) => ({ name, key })), allowDownload, position);
      }
      setS(result);
      if (result?.ok) {
        form.reset();
        setNames([]);
        router.refresh();
      }
    } catch (err) {
      const error = t("تعذّر رفع الملف: {reason}", { reason: err instanceof Error ? err.message : String(err) });
      setS({ error });
      toast("error", error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-2">
      <h3 className="font-bold">{t("رفع PDF")}</h3>
      <p className="muted">{t("ملفات PowerPoint: احفظها كـ PDF أولًا (ملف ← حفظ باسم ← PDF).")}</p>
      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (input.current && e.dataTransfer.files.length) {
            input.current.files = e.dataTransfer.files;
            setNames(Array.from(e.dataTransfer.files, (f) => f.name));
          }
        }}
        className={`flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-3 text-center text-sm ${over ? "border-blue-700 bg-blue-50" : "border-slate-300"}`}
      >
        <span className="font-semibold">{t("اسحب الملفات هنا")}</span>
        <span className="text-slate-500">{t("أو اضغط للاختيار")}</span>
        {names.length > 0 && <span className="mt-2 text-blue-800">{names.join(t("، "))}</span>}
        <input ref={input} type="file" name="files" accept="application/pdf,.pdf,.ppt,.pptx" multiple className="hidden"
          onChange={(e) => setNames(Array.from(e.target.files ?? [], (f) => f.name))} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="allowDownload" /> {t("السماح بتحميله (لأوراق التمارين)")}
      </label>
      <input type="hidden" name="position" value={position} />
      <Msg s={s} />
      <button type="submit" className="btn-primary" disabled={busy}>{busy ? t("جارٍ...") : t("رفع")}</button>
    </form>
  );
}
