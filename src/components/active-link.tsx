"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Nav link that switches to a dark/filled style while its page is open.
// Root links ("/" and "/t") match only exactly; others also match sub-pages.
export default function ActiveLink({ href, className, activeClassName, idleClassName, children }: {
  href: string; className: string; activeClassName: string; idleClassName: string; children: React.ReactNode;
}) {
  const path = usePathname() || "/";
  const exact = href === "/" || href === "/t";
  const active = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={`${className} ${active ? activeClassName : idleClassName}`}>
      {children}
    </Link>
  );
}
