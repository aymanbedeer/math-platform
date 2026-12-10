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
function isIOS() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** Site opened from the iPhone home-screen icon: Apple does not let speech recognition work there. */
function isIOSHomeScreenApp() {
  const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true
    || window.matchMedia?.("(display-mode: standalone)").matches;
  return isIOS() && standalone;
}

export function VoiceTextarea({ name, rows = 3, placeholder, required }: {
  name: string; rows?: number; placeholder?: string; required?: boolean;
}) {
  const { t, lang } = useI18n();
  const box = useRef<HTMLTextAreaElement>(null);
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState("");
  const [hint, setHint] = useState("");

  useEffect(() => () => { wanted.current = false; rec.current?.abort(); }, []);

  function clearWatchdog() {
    if (watchdog.current) clearTimeout(watchdog.current);
    watchdog.current = null;
  }

  function finish() {
    wanted.current = false;
    clearWatchdog();
    setListening(false);
    setHint("");
    rec.current = null;
  }

  function stop() {
    wanted.current = false;
    const r = rec.current;
    if (!r) return finish();
    r.stop();
    // Some phones never send "end" after stop: close it ourselves.
    setTimeout(() => { if (rec.current === r) { r.abort(); finish(); } }, 1500);
  }

  function start() {
    if (isIOSHomeScreenApp()) {
      // Opening the keyboard here lets the teacher use the iPhone's own
      // dictation (the microphone key on the keyboard), which works everywhere.
      box.current?.focus();
      setNote(t("في تطبيق الشاشة الرئيسية بالآيفون: اضغط زر الميكروفون 🎤 في أسفل لوحة المفاتيح وتحدث، وسيُكتب كلامك هنا. أو افتح الموقع في Safari ليعمل زر الميكروفون هذا مباشرة."));
      return;
    }
    const Ctor = getRecognition();
    if (!Ctor) {
      setNote(t("هذا المتصفح لا يدعم الإدخال الصوتي. استخدم زر الميكروفون في لوحة مفاتيح الهاتف، أو افتح الصفحة في Chrome أو Safari."));
      return;
    }
    const el = box.current!;
    const ios = isIOS();
    // Keep what is already typed; spoken words are added after it.
    let committed = el.value.trim() ? el.value.replace(/\s*$/, " ") : "";
    let gotText = false;
    let emptyRuns = 0;
    let failed = false;

    const write = (text: string) => {
      el.value = committed + text;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.scrollTop = el.scrollHeight;
    };

    const session = () => {
      const r = new Ctor();
      let text = "";
      r.lang = lang === "en" ? "en-US" : "ar-SA";
      // iPhone Safari is unreliable in continuous mode: listen one phrase at a
      // time there and start again by itself until the teacher presses stop.
      r.continuous = !ios;
      r.interimResults = true;
      r.onresult = (e) => {
        let s = "";
        for (let i = 0; i < e.results.length; i++) s += e.results[i][0]?.transcript ?? "";
        text = s.trimStart();
        if (text) { gotText = true; clearWatchdog(); setHint(""); }
        write(text);
      };
      r.onerror = (e) => {
        if (e.error === "no-speech" || e.error === "aborted") return;
        failed = true;
        wanted.current = false;
        if (e.error === "not-allowed") {
          setNote(t("اسمح للموقع باستخدام الميكروفون من إعدادات المتصفح ثم حاول مرة أخرى."));
        } else if (e.error === "service-not-allowed") {
          setNote(t("الإدخال الصوتي متوقف في الجهاز. في الآيفون: الإعدادات ← عام ← لوحة المفاتيح ← فعّل «الإملاء»، ثم حاول مرة أخرى."));
        } else if (e.error === "language-not-supported") {
          setNote(t("لغة الإدخال الصوتي غير مدعومة في هذا المتصفح. استخدم زر الميكروفون في لوحة مفاتيح الهاتف."));
        } else {
          setNote(t("تعذر تشغيل الإدخال الصوتي. تأكد من اتصال الإنترنت وحاول مرة أخرى.") + ` (${e.error})`);
        }
      };
      r.onend = () => {
        if (text) { committed = committed + text + " "; write(""); emptyRuns = 0; } else emptyRuns++;
        if (wanted.current && !failed && ios && emptyRuns < 3) {
          try { const next = session(); next.start(); rec.current = next; return; } catch { /* fall through */ }
        }
        if (!gotText && !failed) setNote(t("لم يصل أي نص. اضغط الميكروفون وتحدث بوضوح، أو استخدم زر الميكروفون في لوحة مفاتيح الهاتف."));
        finish();
      };
      return r;
    };

    try {
      const r = session();
      wanted.current = true;
      r.start();
      rec.current = r;
      setListening(true);
      setNote("");
      setHint("");
      clearWatchdog();
      watchdog.current = setTimeout(() => {
        if (!gotText) setHint(t("لا يظهر النص؟ اضغط ■ ثم استخدم زر الميكروفون في لوحة مفاتيح الهاتف."));
      }, 8000);
    } catch {
      finish();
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
      {listening && hint && <p className="text-sm text-amber-700">{hint}</p>}
      {!listening && note && <p className="text-sm text-amber-700">{note}</p>}
      {!listening && !note && <p className="muted text-xs">{t("اضغط 🎤 وتحدث لكتابة الإعلان بصوتك")}</p>}
    </div>
  );
}
