"use client";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";

/* Minimal typing for the browser's Web Speech API (Chrome, Edge, Safari on iPhone/Mac). */
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};

function getRecognition(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => Recognition) | null;
}

/**
 * A textarea with a microphone button: the teacher speaks and the words are
 * written into the box (Arabic, or English when the interface is English).
 * Free: uses the browser's own speech recognition, nothing is sent to our server.
 */
export function VoiceTextarea({ name, rows = 3, placeholder, required }: {
  name: string; rows?: number; placeholder?: string; required?: boolean;
}) {
  const { t, lang } = useI18n();
  const box = useRef<HTMLTextAreaElement>(null);
  const rec = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => () => rec.current?.abort(), []);

  function stop() {
    rec.current?.stop();
  }

  function start() {
    const Ctor = getRecognition();
    if (!Ctor) {
      setNote(t("هذا المتصفح لا يدعم الإدخال الصوتي. استخدم زر الميكروفون في لوحة مفاتيح الهاتف، أو افتح الصفحة في Chrome أو Safari."));
      return;
    }
    const el = box.current!;
    // Keep what is already typed; spoken words are added after it.
    const base = el.value.trim() ? el.value.replace(/\s*$/, " ") : "";
    const r = new Ctor();
    r.lang = lang === "en" ? "en-US" : "ar-SA";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      el.value = base + text.trimStart();
      el.scrollTop = el.scrollHeight;
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setNote(t("اسمح للموقع باستخدام الميكروفون من إعدادات المتصفح ثم حاول مرة أخرى."));
      } else if (e.error === "no-speech") {
        setNote(t("لم يُسمع أي كلام. اضغط الميكروفون وتحدث بوضوح."));
      } else if (e.error !== "aborted") {
        setNote(t("تعذر تشغيل الإدخال الصوتي. تأكد من اتصال الإنترنت وحاول مرة أخرى."));
      }
    };
    r.onend = () => { setListening(false); rec.current = null; };
    try {
      r.start();
      rec.current = r;
      setListening(true);
      setNote("");
    } catch {
      setNote(t("تعذر تشغيل الإدخال الصوتي. تأكد من اتصال الإنترنت وحاول مرة أخرى."));
    }
  }

  return (
    <div className="space-y-1">
      <div className="relative">
        <textarea
          ref={box} name={name} rows={rows} required={required}
          className="input pe-14" placeholder={placeholder}
        />
        <button
          type="button"
          onClick={listening ? stop : start}
          aria-label={listening ? t("إيقاف التسجيل") : t("إدخال صوتي")}
          title={listening ? t("إيقاف التسجيل") : t("إدخال صوتي")}
          className={`absolute end-2 top-2 flex h-10 w-10 items-center justify-center rounded-full border transition ${
            listening ? "animate-pulse border-red-600 bg-red-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
          }`}
        >
          {listening ? (
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0" /><path d="M12 17v5" /><path d="M8 22h8" />
            </svg>
          )}
        </button>
      </div>
      {listening && <p className="text-sm font-medium text-red-600">{t("جارٍ الاستماع… تحدث الآن، واضغط ■ للإيقاف")}</p>}
      {!listening && note && <p className="text-sm text-amber-700">{note}</p>}
      {!listening && !note && <p className="muted text-xs">{t("اضغط 🎤 وتحدث لكتابة الإعلان بصوتك")}</p>}
    </div>
  );
}
