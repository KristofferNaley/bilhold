/**
 * Filtrering og visning av kostnader til Kostnader-siden. Rene funksjoner.
 * Bompenger og parkering behandles alltid som hver sin kategori: det finnes ingen «bom og parkering»-rad,
 * og samling per måned gjelder bare den ene kategorien som er valgt.
 */
import { KATEGORI_GRUPPE, KATEGORIER, KOSTNADSGRUPPER, REPARASJONSTYPER, REPARASJONSTYPE_NAVN, type DatoPresisjon, type Kategori, type Kostnadsgruppe, type Reparasjonstype } from "./kategorier";
import { etAarTilbake } from "./calc/kostnadsgrupper";

export const FANER = ["oversikt", "hendelser", "lopende", "alle"] as const;
export type Fane = (typeof FANER)[number];

export interface KostnadRad {
  id: number;
  vehicleId: number;
  kategori: Kategori;
  dato: string;
  datoPresisjon: DatoPresisjon;
  belop: number;
  verksted: string | null;
  notat: string | null;
  kilde: string | null;
  reparasjonstype?: Reparasjonstype | null;
}

export type Periode = { type: "aar"; aar: number } | { type: "12m" } | { type: "alle" };

export function lesPeriode(v: string | undefined, idag: string): Periode {
  if (v === "alle") return { type: "alle" };
  if (v === "12m") return { type: "12m" };
  if (v && /^\d{4}$/.test(v)) return { type: "aar", aar: Number(v) };
  return { type: "aar", aar: Number(idag.slice(0, 4)) };
}

export const periodeNokkel = (p: Periode) => (p.type === "aar" ? String(p.aar) : p.type);

export function iPeriode(dato: string, p: Periode, idag: string): boolean {
  if (p.type === "alle") return true;
  if (p.type === "aar") return dato.startsWith(`${p.aar}-`);
  return dato >= etAarTilbake(idag) && dato <= idag;
}

export function lesFane(v: string | undefined): Fane {
  return (FANER as readonly string[]).includes(v ?? "") ? (v as Fane) : "oversikt";
}

export function lesKategori(v: string | undefined): Kategori | null {
  return (KATEGORIER as readonly string[]).includes(v ?? "") ? (v as Kategori) : null;
}

export const gruppeForFane = (f: Fane): Kostnadsgruppe | null => (f === "alle" || f === "oversikt" ? null : f === "hendelser" ? "hendelse" : "lopende");

export function raderIFane(rader: readonly KostnadRad[], fane: Fane): KostnadRad[] {
  const g = gruppeForFane(fane);
  return g ? rader.filter((r) => KATEGORI_GRUPPE[r.kategori] === g) : [...rader];
}

/** Reparasjonstypene som er i bruk, i fast rekkefølge. */
export const reparasjonstyperMedData = (rader: readonly KostnadRad[]): Reparasjonstype[] =>
  REPARASJONSTYPER.filter((t) => rader.some((r) => r.kategori === "reparasjon" && r.reparasjonstype === t));

/** Søk i verksted, notat, kilde og reparasjonstype, uten hensyn til store/små bokstaver. */
export function sok(rader: readonly KostnadRad[], q: string): KostnadRad[] {
  const t = q.trim().toLowerCase();
  if (!t) return [...rader];
  return rader.filter((r) => [r.verksted, r.notat, r.kilde, r.reparasjonstype && REPARASJONSTYPE_NAVN[r.reparasjonstype]].some((x) => x && x.toLowerCase().includes(t)));
}

/** Nyeste først. */
export const nyesteFoerst = (a: KostnadRad, b: KostnadRad) => (a.dato === b.dato ? b.id - a.id : a.dato < b.dato ? 1 : -1);

export interface MaanedRad {
  /** ÅÅÅÅ-MM */
  maaned: string;
  vehicleId: number;
  belop: number;
  antall: number;
  kilder: string[];
  /** true når minst én av oppføringene har eksakt dato; ellers er datoen anslått (månedspresisjon) */
  harEksaktDato: boolean;
  /** Siste eksakte dato i måneden, brukt til «t.o.m.» på pågående måned */
  sisteDato: string | null;
}

/** Slår oppføringer sammen per måned og bil. Kalles bare med rader fra én og samme kategori. */
export function perMaaned(rader: readonly KostnadRad[]): MaanedRad[] {
  const m = new Map<string, MaanedRad>();
  for (const r of rader) {
    if (r.datoPresisjon === "aar" || r.datoPresisjon === "eierperiode") continue;
    const nokkel = `${r.vehicleId}|${r.dato.slice(0, 7)}`;
    const rad = m.get(nokkel) ?? { maaned: r.dato.slice(0, 7), vehicleId: r.vehicleId, belop: 0, antall: 0, kilder: [], harEksaktDato: false, sisteDato: null };
    rad.belop += r.belop;
    rad.antall += 1;
    const kilde = r.verksted ?? r.kilde;
    if (kilde && !rad.kilder.includes(kilde)) rad.kilder.push(kilde);
    if (r.datoPresisjon === "dag") {
      rad.harEksaktDato = true;
      if (!rad.sisteDato || r.dato > rad.sisteDato) rad.sisteDato = r.dato;
    }
    m.set(nokkel, rad);
  }
  return [...m.values()].sort((a, b) => (a.maaned === b.maaned ? a.vehicleId - b.vehicleId : a.maaned < b.maaned ? 1 : -1));
}

/** Oppføringer som ikke kan plasseres i en måned (år/eierperiode), for kategorier som samles per måned. */
export const utenMaaned = (rader: readonly KostnadRad[]) => rader.filter((r) => r.datoPresisjon === "aar" || r.datoPresisjon === "eierperiode");

export interface FaneSum {
  fane: Fane;
  belop: number;
  antall: number;
}

/** Summene til listefanene. Oversikten viser det samme som «Alle» og har ingen egen sum. */
export function faneSummer(rader: readonly KostnadRad[]): FaneSum[] {
  return FANER.filter((f) => f !== "oversikt").map((fane) => {
    const r = raderIFane(rader, fane);
    return { fane, belop: r.reduce((a, x) => a + x.belop, 0), antall: r.length };
  });
}

/** Kategorier med oppføringer i en gruppe, i fast rekkefølge (bompenger og parkering ved siden av hverandre). */
export function kategorierMedData(rader: readonly KostnadRad[], gruppe: Kostnadsgruppe): Kategori[] {
  return KATEGORIER.filter((k) => KATEGORI_GRUPPE[k] === gruppe && rader.some((r) => r.kategori === k));
}

/** År med oppføringer, nyeste først. */
export function aarMedData(rader: readonly { dato: string }[]): number[] {
  return [...new Set(rader.map((r) => Number(r.dato.slice(0, 4))))].sort((a, b) => b - a);
}

export { KOSTNADSGRUPPER };

export interface KategoriMaaned extends MaanedRad {
  kategori: Kategori;
}

/**
 * Én rad per måned og kategori (sum og antall). Kategoriene slås aldri sammen, så bompenger og parkering
 * får hver sin rad i samme måned. Oppføringer uten månedspresisjon (år/eierperiode) returneres separat.
 */
export function maanedsRader(rader: readonly KostnadRad[]): { rader: KategoriMaaned[]; utenMaaned: KostnadRad[] } {
  const kats = KATEGORIER.filter((k) => rader.some((r) => r.kategori === k));
  const ut = kats.flatMap((k) => perMaaned(rader.filter((r) => r.kategori === k)).map((m) => ({ ...m, kategori: k })));
  const rang = (k: Kategori) => KATEGORIER.indexOf(k);
  ut.sort((a, b) => (a.maaned === b.maaned ? rang(a.kategori) - rang(b.kategori) : a.maaned < b.maaned ? 1 : -1));
  return { rader: ut, utenMaaned: utenMaaned(rader) };
}
