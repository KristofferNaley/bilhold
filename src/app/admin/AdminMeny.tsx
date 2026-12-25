"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SIDER = [
  { href: "/admin", tekst: "Oversikt", kort: "Oversikt" },
  { href: "/admin/brukere", tekst: "Brukere", kort: "Brukere" },
  { href: "/admin/tilkoblinger", tekst: "Tilkoblinger og logg", kort: "Logg" },
  { href: "/admin/integrasjoner", tekst: "Integrasjoner", kort: "Nøkler" },
];

export function AdminMeny({ mobil }: { mobil?: boolean }) {
  const sti = usePathname();
  return (
    <nav
      aria-label="Admin"
      className={mobil ? "fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 gap-1 border-t border-kant bg-flate p-2 lg:hidden" : "flex flex-col gap-0.5"}
      style={mobil ? { paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" } : undefined}
    >
      {SIDER.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          aria-current={sti === s.href ? "page" : undefined}
          className={`flex min-h-11 items-center rounded-lg px-3 ${mobil ? "justify-center text-xs" : "text-sm"} ${
            sti === s.href ? "bg-valgt font-medium text-valgt-tekst" : "text-dempet hover:bg-kant/60 hover:text-tekst"
          }`}
        >
          {mobil ? s.kort : s.tekst}
        </Link>
      ))}
    </nav>
  );
}
