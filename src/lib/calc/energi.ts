/** Laderegnskap for elbil. Rene funksjoner; beløp i øre, datoer ÅÅÅÅ-MM-DD. */
import { dagerMellom } from "../dato";
import type { Ladested } from "../kategorier";
import type { Avlesning } from "./kmPerAar";

export interface Lading {
  dato: string;
  belop: number;
  kwh: number | null;
  ladested: Ladested | null;
}

export interface LadeMaaned {
  maaned: string;
  belop: number;
  kwh: number;
  antall: number;
  /** Øre per kWh, bare fra oppføringer som har kWh */
  orePerKwh: number | null;
}

const snitt = (belop: number, kwh: number) => (kwh > 0 ? Math.round(belop / kwh) : null);

/** Km-stand på en dato ved lineær interpolasjon mellom avlesninger. null utenfor avlesningenes spenn. */
export function kmPaaDato(avl: ReadonlyArray<Avlesning>, dato: string): number | null {
  const s = [...avl].sort((a, b) => (a.dato < b.dato ? -1 : a.dato > b.dato ? 1 : a.km - b.km));
  if (s.length === 0 || dato < s[0]!.dato || dato > s.at(-1)!.dato) return null;
  const etter = s.findIndex((a) => a.dato >= dato);
  const e = s[etter]!;
  if (e.dato === dato || etter === 0) return e.km;
  const f = s[etter - 1]!;
  const t = dagerMellom(f.dato, e.dato);
  return t === 0 ? e.km : Math.round(f.km + ((e.km - f.km) * dagerMellom(f.dato, dato)) / t);
}

export function ladingPerMaaned(rader: ReadonlyArray<Lading>): LadeMaaned[] {
  const m = new Map<string, Lading[]>();
  for (const r of rader) {
    const k = r.dato.slice(0, 7);
    m.set(k, [...(m.get(k) ?? []), r]);
  }
  return [...m.entries()]
    .map(([maaned, l]) => {
      const med = l.filter((x) => (x.kwh ?? 0) > 0);
      return {
        maaned,
        belop: l.reduce((a, x) => a + x.belop, 0),
        kwh: l.reduce((a, x) => a + (x.kwh ?? 0), 0),
        antall: l.length,
        orePerKwh: snitt(med.reduce((a, x) => a + x.belop, 0), med.reduce((a, x) => a + (x.kwh ?? 0), 0)),
      };
    })
    .sort((a, b) => (a.maaned < b.maaned ? 1 : -1));
}

export interface StedSum {
  sted: Ladested | "ukjent";
  belop: number;
  kwh: number;
  antall: number;
  orePerKwh: number | null;
}

/** Fordeling hjemme / jobb / offentlig, med snitt kr/kWh per sted. */
export function ladingPerSted(rader: ReadonlyArray<Lading>): StedSum[] {
  const m = new Map<StedSum["sted"], Lading[]>();
  for (const r of rader) m.set(r.ladested ?? "ukjent", [...(m.get(r.ladested ?? "ukjent") ?? []), r]);
  return [...m.entries()]
    .map(([sted, l]) => {
      const med = l.filter((x) => (x.kwh ?? 0) > 0);
      return { sted, belop: l.reduce((a, x) => a + x.belop, 0), kwh: l.reduce((a, x) => a + (x.kwh ?? 0), 0), antall: l.length, orePerKwh: snitt(med.reduce((a, x) => a + x.belop, 0), med.reduce((a, x) => a + (x.kwh ?? 0), 0)) };
    })
    .sort((a, b) => b.belop - a.belop);
}

export interface Forbruk {
  kwhPer100Km: number;
  orePerKm: number;
  km: number;
  fra: string;
  til: string;
}

/**
 * Forbruk fra første til siste lading som har kWh: kWh ladet etter den første ladingen delt på km kjørt mellom dem.
 * Inkluderer ladetap. null hvis det er under 3 ladinger, under 200 km, eller km ikke kan beregnes (mangler avlesninger).
 */
export function forbruk(rader: ReadonlyArray<Lading>, avl: ReadonlyArray<Avlesning>): Forbruk | null {
  const l = rader.filter((r) => (r.kwh ?? 0) > 0).sort((a, b) => (a.dato < b.dato ? -1 : 1));
  if (l.length < 3) return null;
  const fra = l[0]!.dato, til = l.at(-1)!.dato;
  const k0 = kmPaaDato(avl, fra), k1 = kmPaaDato(avl, til);
  if (k0 == null || k1 == null || k1 - k0 < 200) return null;
  const etter = l.slice(1);
  const kwh = etter.reduce((a, x) => a + x.kwh!, 0);
  const belop = etter.reduce((a, x) => a + x.belop, 0);
  const km = k1 - k0;
  return { kwhPer100Km: Math.round((kwh / km) * 1000) / 10, orePerKm: Math.round(belop / km), km, fra, til };
}

/** Under dette er forbruket ikke realistisk for en elbil: da mangler det registrerte ladinger. */
export const MIN_TROLIG_KWH_PER_100KM = 11;

export interface Intervall {
  fra: string;
  til: string;
  km: number;
  kwh: number;
  belop: number;
  kwhPer100Km: number;
  orePerKm: number;
}

/**
 * Forbruk mellom faktiske km-avlesninger. Avlesninger slås sammen til intervallet er minst 60 dager og 1 000 km,
 * så enkeltladinger rundt endepunktene ikke slår for hardt ut. Bare intervaller innenfor perioden med ladedata
 * tas med. Ladinger etter `fra` til og med `til` teller.
 */
export function forbrukPerIntervall(rader: ReadonlyArray<Lading>, avl: ReadonlyArray<Avlesning>, minDager = 60, minKm = 1000): Intervall[] {
  const l = rader.filter((r) => (r.kwh ?? 0) > 0).sort((a, b) => (a.dato < b.dato ? -1 : 1));
  if (l.length === 0) return [];
  const forste = l[0]!.dato, siste = l.at(-1)!.dato;
  const s = [...avl].sort((a, b) => (a.dato < b.dato ? -1 : a.dato > b.dato ? 1 : a.km - b.km)).filter((a) => a.dato >= forste);
  const ut: Intervall[] = [];
  let start = s[0];
  for (const a of s.slice(1)) {
    if (a.dato > siste) break;
    const km = a.km - start!.km;
    if (km < minKm || dagerMellom(start!.dato, a.dato) < minDager) continue;
    const i = l.filter((x) => x.dato > start!.dato && x.dato <= a.dato);
    const kwh = i.reduce((n, x) => n + x.kwh!, 0);
    const belop = i.reduce((n, x) => n + x.belop, 0);
    if (i.length > 0) ut.push({ fra: start!.dato, til: a.dato, km, kwh, belop, kwhPer100Km: Math.round((kwh / km) * 1000) / 10, orePerKm: Math.round(belop / km) });
    start = a;
  }
  return ut.reverse();
}

/** Hva bilen går på, ut fra drivstofftype fra SVV. Ukjent type behandles som fossil. */
export function energiType(drivstofftype: string | null): { elektrisk: boolean; fossil: boolean; tekst: string } {
  const t = (drivstofftype ?? "").toLocaleLowerCase("nb");
  const hybrid = t.includes("hybrid") || (t.includes("elektr") && /bensin|diesel/.test(t));
  const elektrisk = hybrid || t.includes("elektr");
  const fossil = hybrid || !t.includes("elektr");
  return { elektrisk, fossil, tekst: elektrisk && fossil ? "Lading og drivstoff" : elektrisk ? "Lading" : "Drivstoff" };
}
