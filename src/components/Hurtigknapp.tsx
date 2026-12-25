"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ikon } from "./Ikon";

/** Flytende "+" på mobil. Skjules i skjemaer, der den ville dekket Lagre-knappen. */
export function Hurtigknapp() {
  const sti = usePathname();
  if (sti.startsWith("/registrer") || sti.startsWith("/oppforing") || sti.endsWith("/ny") || sti.endsWith("/rediger")) return null;
  const bil = /^\/biler\/(\d+)$/.exec(sti)?.[1];
  return (
    <nav aria-label="Hurtighandling" className="print:hidden">
    <Link
      href={bil ? `/registrer?bil=${bil}` : "/registrer"}
      aria-label="Registrer"
      className="fixed right-4 bottom-24 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-accent-tekst shadow-lg hover:bg-accent-hover lg:hidden"
      style={{ marginBottom: "env(safe-area-inset-bottom)" }}
    >
      <Ikon navn="pluss" storrelse={24} />
    </Link>
    </nav>
  );
}
