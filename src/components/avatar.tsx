import { avatarUrl } from "@/lib/avatar";

/** Round profile photo, or the first letter of the name on a coloured circle when there is none. */
export default function Avatar({ user, className = "h-9 w-9 text-sm" }: {
  user: { id: number; fullName: string; avatarKey: string | null }; className?: string;
}) {
  const src = avatarUrl(user);
  const base = `inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`;
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={user.fullName} className={`${base} bg-slate-100 object-cover`} loading="lazy" decoding="async" />;
  }
  const colors = ["bg-blue-100 text-blue-800", "bg-emerald-100 text-emerald-800", "bg-amber-100 text-amber-800", "bg-rose-100 text-rose-800", "bg-violet-100 text-violet-800", "bg-sky-100 text-sky-800"];
  return (
    <span aria-hidden="true" className={`${base} font-bold ${colors[user.id % colors.length]}`}>
      {Array.from(user.fullName.trim())[0] ?? "?"}
    </span>
  );
}
