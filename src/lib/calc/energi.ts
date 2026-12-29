/** Regnskap for lading og drivstoff. Rene funksjoner; beløp i øre, datoer ÅÅÅÅ-MM-DD. Bare det som er registrert, ingen anslag. */
import type { Kategori, Ladested } from "../kategorier";

export interface EnergiRad {
  id: number;
  dato: string;
  kategori: Kategori;
  belop: number;
  kwh: number | null;
  ladested: Ladested | null;
}

export interface EnergiMaaned<T extends EnergiRad> {
  /** ÅÅÅÅ-MM */
  maaned: string;
  belop: number;
  rader: T[];
}

const nyestFoerst = (a: EnergiRad, b: EnergiRad) => (a.dato < b.dato ? 1 : a.dato > b.dato ? -1 : b.id - a.id);

/** År med lading eller drivstoff, nyeste først. */
export function energiAar(rader: ReadonlyArray<EnergiRad>): string[] {
  return [...new Set(rader.map((r) => r.dato.slice(0, 4)))].sort().reverse();
}

/** Alle tolv månedene i året, januar først. Måneder uten oppføringer har 0 og tom liste. */
export function energiPerMaaned<T extends EnergiRad>(rader: ReadonlyArray<T>, aar: string): EnergiMaaned<T>[] {
  return Array.from({ length: 12 }, (_, i) => {
    const maaned = `${aar}-${String(i + 1).padStart(2, "0")}`;
    const m = rader.filter((r) => r.dato.startsWith(maaned)).sort(nyestFoerst);
    return { maaned, belop: m.reduce((a, r) => a + r.belop, 0), rader: m };
  });
}

/** Pris (øre per kWh) og sted fra siste lading, til forslag i skjemaet. Prisen regnes av beløpet, så den stemmer også etter en rettelse. */
export function sisteLading(rader: ReadonlyArray<EnergiRad>): { orePerKwh: number | null; sted: Ladested | null } | null {
  const l = rader.filter((r) => r.kategori === "lading").sort(nyestFoerst)[0];
  return l ? { orePerKwh: l.kwh ? Math.round(l.belop / l.kwh) : null, sted: l.ladested } : null;
}

/** Hva bilen går på, ut fra drivstofftype fra SVV. Ukjent type behandles som fossil. */
export function energiType(drivstofftype: string | null): { elektrisk: boolean; fossil: boolean; tekst: string } {
  const t = (drivstofftype ?? "").toLocaleLowerCase("nb");
  const hybrid = t.includes("hybrid") || (t.includes("elektr") && /bensin|diesel/.test(t));
  const elektrisk = hybrid || t.includes("elektr");
  const fossil = hybrid || !t.includes("elektr");
  return { elektrisk, fossil, tekst: elektrisk && fossil ? "Lading og drivstoff" : elektrisk ? "Lading" : "Drivstoff" };
}
