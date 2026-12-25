"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ikon, type IkonNavn } from "./Ikon";
import { Logo } from "./Logo";
import type { MenyBil } from "@/lib/data";

const HOVEDMENY: { href: string; tekst: string; ikon: IkonNavn; match: (s: string) => boolean }[] = [
  { href: "/", tekst: "Garasjen", ikon: "garasje", match: (s) => s === "/" },
  { href: "/kostnader", tekst: "Kostnader", ikon: "kostnader", match: (s) => s.startsWith("/kostnader") },
  { href: "/lading", tekst: "Lading og drivstoff", ikon: "k_drivstoff", match: (s) => s.startsWith("/lading") },
  { href: "/sammenligning", tekst: "Sammenlign biler", ikon: "bilpark", match: (s) => s.startsWith("/sammenligning") },
  { href: "/dokumenter", tekst: "Dokumenter", ikon: "dokumenter", match: (s) => s.startsWith("/dokumenter") },
];

const lenkeKlasse = (aktiv: boolean) =>
  `flex min-h-10 items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${
    aktiv ? "bg-valgt font-medium text-valgt-tekst [&_span]:text-valgt-tekst" : "text-dempet hover:bg-kant/60 hover:text-tekst"
  }`;

/** Venstre sidemeny på PC (lg og opp). `bunn` er brukerlinje og utlogging, laget på tjeneren. */
export function Sidemeny({ biler, bunn, erAdmin }: { biler: MenyBil[]; bunn: React.ReactNode; erAdmin: boolean }) {
  const sti = usePathname();
  const aktive = biler.filter((b) => b.aktiv);
  const tidligere = biler.filter((b) => !b.aktiv);
  const bilLenke = (b: MenyBil) => {
    const erHer = sti === `/biler/${b.id}` || sti.startsWith(`/biler/${b.id}/`);
    return (
      <Link key={b.id} href={`/biler/${b.id}`} aria-current={erHer ? "page" : undefined} className={`${lenkeKlasse(erHer)} justify-between`}>
        <span className="min-w-0">
          <span className="block truncate">{b.kallenavn ?? `${b.merke} ${b.modell}`}</span>
          <span className="block truncate font-mono text-[11px] tracking-wide text-dempet">
            {b.regnr}
            {b.kallenavn && <span className="font-sans tracking-normal"> · {b.merke} {b.modell}</span>}
          </span>
        </span>
        {b.erAktivBil && <span className="shrink-0 text-[11px] text-accent-lenke">Aktiv</span>}
      </Link>
    );
  };
  return (
    <aside className="sidemeny sticky top-0 hidden h-dvh print:!hidden w-64 shrink-0 flex-col gap-5 overflow-y-auto border-r border-kant bg-sidebar px-3.5 py-5 lg:flex">
      <div className="flex items-center justify-between gap-2">
        <Link href="/" className="flex items-center gap-2.5 px-2 py-1">
          <span className="text-accent">
            <Logo />
          </span>
          <span className="tall text-xl">Bilhold</span>
        </Link>
        <Link href="/oppforing/ny" title="Ny utgift" aria-label="Ny utgift" className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-tekst hover:bg-accent-hover">
          <Ikon navn="pluss" storrelse={18} />
        </Link>
      </div>
      <nav aria-label="Hovedmeny" className="flex flex-col gap-0.5">
        {HOVEDMENY.map((m) => (
          <Link key={m.href} href={m.href} aria-current={m.match(sti) ? "page" : undefined} className={lenkeKlasse(m.match(sti))}>
            <Ikon navn={m.ikon} /> {m.tekst}
          </Link>
        ))}
      </nav>
      {biler.length > 0 && (
        <nav aria-label="Bilparken" className="flex flex-col gap-0.5">
          <div className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-dempet uppercase">Bilparken</div>
          {aktive.map(bilLenke)}
          {tidligere.length > 0 && (
            <details open={tidligere.some((b) => sti.startsWith(`/biler/${b.id}`))} className="group">
              <summary className="flex min-h-10 cursor-pointer list-none items-center rounded-lg px-3 py-2 text-sm text-dempet hover:bg-kant/60 hover:text-tekst">
                Tidligere biler ({tidligere.length})
              </summary>
              <div className="flex flex-col gap-0.5">{tidligere.map(bilLenke)}</div>
            </details>
          )}
        </nav>
      )}
      <div className="mt-auto flex flex-col gap-0.5 border-t border-kant pt-3.5">
        {erAdmin && (
          <Link href="/admin" className={lenkeKlasse(false)}>
            <Ikon navn="innstillinger" /> Admin
          </Link>
        )}
        {bunn}
      </div>
    </aside>
  );
}

/** Skjules i skjemaer, der den ville dekket Lagre-knappen (samme regel som Hurtigknapp). */
function iSkjema(sti: string) {
  return sti.startsWith("/oppforing") || sti.endsWith("/ny") || sti.endsWith("/rediger");
}

/** Bunnmeny på mobil og nettbrett (under lg). */
export function Bunnmeny({ forsteBilId }: { forsteBilId: number | null }) {
  const sti = usePathname();
  if (iSkjema(sti)) return null;
  const punkter: { href: string; tekst: string; ikon: IkonNavn; aktiv: boolean }[] = [
    { href: "/", tekst: "Garasjen", ikon: "garasje", aktiv: sti === "/" },
    { href: "/kostnader", tekst: "Kostnader", ikon: "kostnader", aktiv: sti.startsWith("/kostnader") },
    { href: "/lading", tekst: "Lading", ikon: "k_drivstoff", aktiv: sti.startsWith("/lading") },
    { href: "/dokumenter", tekst: "Dokumenter", ikon: "dokumenter", aktiv: sti.startsWith("/dokumenter") },
    { href: "/mer", tekst: "Mer", ikon: "mer", aktiv: sti.startsWith("/mer") || sti.startsWith("/sammenligning") },
  ];
  return (
    <nav
      aria-label="Hovedmeny"
      className="fixed inset-x-0 bottom-0 z-30 flex justify-around print:hidden border-t border-kant bg-flate pt-1.5 lg:hidden"
      style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
    >
      {punkter.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          aria-current={p.aktiv ? "page" : undefined}
          className={`flex min-h-11 min-w-16 flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] ${p.aktiv ? "text-accent-lenke" : "text-dempet"}`}
        >
          <Ikon navn={p.ikon} storrelse={22} />
          {p.tekst}
        </Link>
      ))}
    </nav>
  );
}
