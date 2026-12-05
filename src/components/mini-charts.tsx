// Small, dependency-free charts for the teacher summary page (plain HTML + CSS, server rendered).

/** Vertical single-series bar chart. The highlighted bar (usually "now") is gold, the rest navy. */
export function BarChart({ data, highlight, height = 140, format = String }: {
  data: { key: string; label: string; value: number; tip?: string }[];
  highlight?: string;
  height?: number;
  format?: (n: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const best = data.reduce((a, d) => (d.value > a.value ? d : a), data[0]);
  return (
    <div className="flex items-end gap-1.5 sm:gap-3" style={{ height: height + 44 }} role="img"
      aria-label={data.map((d) => `${d.label}: ${format(d.value)}`).join("، ")}>
      {data.map((d) => {
        const h = d.value ? Math.max(4, Math.round((d.value / max) * height)) : 2;
        const hl = d.key === highlight;
        const showLabel = hl || d.key === best?.key;
        return (
          <div key={d.key} className="group relative flex min-w-0 flex-1 flex-col items-center justify-end" title={d.tip ?? `${d.label}: ${format(d.value)}`}>
            <span className={`mb-1 whitespace-nowrap text-[11px] font-semibold text-slate-700 transition-opacity ${showLabel ? "" : "opacity-0 group-hover:opacity-100"}`} dir="ltr">
              {format(d.value)}
            </span>
            <div className={`w-full max-w-12 rounded-t-[4px] transition-colors ${hl ? "bg-amber-500" : "bg-blue-800/85 group-hover:bg-blue-800"}`} style={{ height: h }} />
            <span className={`mt-1.5 w-full truncate text-center text-[11px] ${hl ? "font-bold text-slate-900" : "text-slate-500"}`}>{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** One horizontal bar split into labelled segments (e.g. active / grace / locked). */
export function SegmentBar({ parts, className = "h-4" }: {
  parts: { label: string; value: number; color: string }[]; className?: string;
}) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return <div className={`${className} rounded-full bg-slate-100`} />;
  return (
    <div className={`flex gap-0.5 overflow-hidden rounded-full bg-slate-100 ${className}`}>
      {parts.filter((p) => p.value > 0).map((p) => (
        <div key={p.label} className={p.color} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label}: ${p.value}`} />
      ))}
    </div>
  );
}

/** Thin progress bar (0..1). */
export function Progress({ value, color = "bg-blue-800" }: { value: number; color?: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </div>
  );
}
