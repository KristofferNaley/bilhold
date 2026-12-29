import Link from "next/link";
import { Ikon } from "./Ikon";
import { IKKE_BEREGNET } from "@/lib/format";
import type { Status } from "@/lib/reminders";
import type { Kategori, Reparasjonstype } from "@/lib/kategorier";
import { oppforingNavn } from "@/lib/format";

/** Viser en verdi, eller "ikke beregnet" i dempet kursiv når den er null. */
export function Verdi({ children, tom }: { children: string; tom?: boolean }) {
  const ikke = tom ?? children === IKKE_BEREGNET;
  return ikke ? <span className="muted italic">{IKKE_BEREGNET}</span> : <>{children}</>;
}

export function Nokkeltall({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <div className="text-xs tracking-wide text-dempet uppercase">{label}</div>
      <div className="tall mt-0.5 text-lg tabular-nums">{children}</div>
      {hint && <div className="text-xs text-dempet">{hint}</div>}
    </div>
  );
}

// Status vises alltid med ord og symbol, ikke bare farge
const STATUS: Record<Status, { tekst: string; symbol: string; stil: string }> = {
  forfalt: { tekst: "Forfalt", symbol: "▲", stil: "bg-feil-flate text-feil" },
  snart: { tekst: "Snart", symbol: "●", stil: "bg-advarsel-flate text-advarsel" },
  ok: { tekst: "I orden", symbol: "✓", stil: "bg-ok-flate text-ok" },
  ukjent: { tekst: "Ukjent", symbol: "?", stil: "bg-kant text-tekst" },
};

export function StatusMerke({ status }: { status: Status }) {
  const s = STATUS[status];
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${s.stil}`}>
      <span aria-hidden>{s.symbol} </span>
      {s.tekst}
    </span>
  );
}

export function AktivMerke() {
  return <span className="inline-block rounded-full bg-ok-flate px-2.5 py-0.5 text-xs font-semibold text-ok">Aktiv</span>;
}

export function EstimatMerke() {
  return (
    <span
      title="Bilen er ikke solgt. Verditap bygger på siste verdivurdering."
      className="inline-block rounded-full border border-dashed border-kant-sterk px-1.5 py-0.5 text-[10px] font-medium text-dempet"
    >
      estimat
    </span>
  );
}

export interface Fokus {
  x: number;
  y: number;
}

/** Hovedbildet. `fokus` (prosent) styrer hva som blir stående igjen når et stående bilde beskjæres til landskap. */
export function Bilbilde({ attachmentId, alt, className = "", fokus }: { attachmentId: number | null; alt: string; className?: string; fokus?: Fokus | null }) {
  if (!attachmentId) {
    return (
      <div className={`flex items-center justify-center bg-kant text-dempet ${className}`}>
        <Ikon navn="bil" storrelse={40} />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/api/filer/${attachmentId}?thumb=1`} alt={alt} className={`object-cover ${className}`} style={fokus ? { objectPosition: `${fokus.x}% ${fokus.y}%` } : undefined} loading="lazy" />;
}

export function Tilbake({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="mb-3 inline-block text-sm muted hover:underline">
      ← {children}
    </Link>
  );
}

export function Feilmelding({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-lg border border-feil/40 bg-feil-flate px-3 py-2 text-sm text-feil">
      {children}
    </p>
  );
}

/** Liten fargeetikett for kategori. Bompenger (gul) og parkering (blågrønn) har hver sin farge. */
export function KategoriMerke({ kategori, reparasjonstype }: { kategori: Kategori; reparasjonstype?: Reparasjonstype | null }) {
  return <span className={`inline-block kat kat-${kategori} rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap`}>{oppforingNavn({ kategori, reparasjonstype })}</span>;
}

/** Nøkkeltallkort (stort tall, liten label, hint). `advarsel` gir oransje kant og hint. */
export function NokkeltallKort({ label, children, hint, advarsel }: { label: string; children: React.ReactNode; hint?: React.ReactNode; advarsel?: boolean }) {
  return (
    <div className={`rounded-2xl border bg-flate px-[18px] py-4 ${advarsel ? "border-advarsel/50" : "border-kant"}`}>
      <div className="text-xs text-dempet">{label}</div>
      <div className="tall mt-1.5 text-2xl tabular-nums">{children}</div>
      {hint && <div className={`mt-1 text-xs ${advarsel ? "text-advarsel" : "text-dempet"}`}>{hint}</div>}
    </div>
  );
}
