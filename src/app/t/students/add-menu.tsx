"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export default function AddStudentsMenu({ label, manual, manualHint, excel, excelHint }: { label: string; manual: string; manualHint: string; excel: string; excelHint: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const item = "flex items-start gap-3 rounded-lg px-3 py-2.5 text-start hover:bg-blue-50";
  return (
    <div ref={ref} className="relative">
      <button type="button" className="btn-primary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {label} <span aria-hidden className={`inline-block text-xs transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && (
        <div role="menu" className="absolute end-0 z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
          <Link role="menuitem" href="/t/students/new" className={item} onClick={() => setOpen(false)}>
            <span className="text-xl" aria-hidden>✍️</span>
            <span><span className="block font-semibold text-slate-800">{manual}</span><span className="block text-xs text-slate-500">{manualHint}</span></span>
          </Link>
          <Link role="menuitem" href="/t/students/import" className={item} onClick={() => setOpen(false)}>
            <span className="text-xl" aria-hidden>📊</span>
            <span><span className="block font-semibold text-slate-800">{excel}</span><span className="block text-xs text-slate-500">{excelHint}</span></span>
          </Link>
        </div>
      )}
    </div>
  );
}
