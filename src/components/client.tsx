"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { useI18n } from "@/i18n/client";

export function SubmitButton({ children, className = "btn-primary", confirm, disabled }: {
  children: React.ReactNode; className?: string; confirm?: string; disabled?: boolean;
}) {
  const { t } = useI18n();
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending || disabled}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
    >
      {pending ? t("جارٍ...") : children}
    </button>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn-light"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? t("تم النسخ ✓") : (label ?? t("نسخ"))}
    </button>
  );
}

/** A name field with a «حفظ» button that stays disabled until the name is actually changed. */
export function RenameForm({ action, name, inputClassName = "", label }: {
  action: (f: FormData) => void | Promise<void>; name: string; inputClassName?: string; label: string;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(name);
  const changed = value.trim() !== "" && value.trim() !== name;
  return (
    // key: after a save the page sends the new name, so the form starts again with the button disabled
    <form key={name} action={action} className="flex min-w-0 flex-1 gap-2">
      <input name="name" value={value} onChange={(e) => setValue(e.target.value)} className={`input min-w-0 flex-1 ${inputClassName}`} maxLength={60} aria-label={label} />
      <SubmitButton className={`${changed ? "btn-primary" : "btn-light"} disabled:cursor-not-allowed disabled:opacity-40`} disabled={!changed}>{t("حفظ")}</SubmitButton>
    </form>
  );
}
