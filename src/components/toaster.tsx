"use client";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";

type Toast = { id: string; kind: "ok" | "error"; text: string };
const EVENT = "app-toast";

/** Show the message box from client code (e.g. after a form that returns { ok } / { error }). */
export function toast(kind: "ok" | "error", text: string) {
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: { id: `c-${Date.now()}-${Math.random()}`, kind, text } }));
}

/** Calls toast() once for every new { ok } / { error } returned by a useActionState action. */
export function useToastState(state: { ok?: string; error?: string } | undefined | null) {
  const last = useRef<typeof state>(undefined);
  useEffect(() => {
    if (!state || state === last.current) return;
    last.current = state;
    if (state.error) toast("error", state.error);
    else if (state.ok) toast("ok", state.ok);
  }, [state]);
}

const clearCookie = () => { document.cookie = "flash=; Max-Age=0; path=/"; };

/** The single message box of the app, mounted once in the root layout. */
export function Toaster({ flash }: { flash: Toast | null }) {
  const { t } = useI18n();
  const [cur, setCur] = useState<Toast | null>(null);
  const seen = useRef<string | null>(null);

  useEffect(() => {
    if (!flash) return;
    clearCookie();
    if (seen.current === flash.id) return;
    seen.current = flash.id;
    setCur(flash);
  }, [flash]);

  useEffect(() => {
    const on = (e: Event) => setCur((e as CustomEvent<Toast>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);

  useEffect(() => {
    if (!cur) return;
    const h = setTimeout(() => setCur(null), cur.kind === "error" ? 6000 : 3000);
    return () => clearTimeout(h);
  }, [cur]);

  if (!cur) return null;
  const ok = cur.kind === "ok";
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[100] flex justify-center px-4" aria-live="polite">
      <div
        key={cur.id}
        role={ok ? "status" : "alert"}
        data-toast={cur.kind}
        className={`toast-in pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl border px-4 py-3 shadow-lg ${
          ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900"
        }`}
      >
        <span className={`grid size-8 shrink-0 place-items-center rounded-full text-white ${ok ? "bg-emerald-600" : "bg-rose-600"}`} aria-hidden>
          {ok ? "✓" : "!"}
        </span>
        <span className="flex-1 text-sm font-semibold">{cur.text}</span>
        <button type="button" onClick={() => setCur(null)} className="rounded-lg px-2 text-lg leading-none opacity-60 hover:opacity-100" aria-label={t("إغلاق")}>
          ×
        </button>
      </div>
    </div>
  );
}
