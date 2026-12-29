/**
 * Kostnad per kalenderår på tvers av bilparken, til tidslinjen.
 * - Oppføringer med eksakt dato, måned eller år havner i sitt år.
 * - Oppføringer med presisjon "eierperiode" fordeles jevnt (per dag) over eierperioden.
 * - Verditapet fordeles jevnt (per dag) over eierperioden. For aktive biler er det et estimat.
 * - Omregistreringsavgiften havner i kjøpsåret.
 * Rene funksjoner; datoer som ÅÅÅÅ-MM-DD.
 */
import { dagerMellom } from "../dato";
import type { DatoPresisjon } from "../kategorier";

export interface PeriodeBil {
  id: number;
  kjopsdato: string | null;
  salgsdato: string | null;
  verditap: number | null; // øre
  /** Omregistreringsavgift som ikke alt er ført som utgift, øre */
  avgift?: number;
}

export interface PeriodeOppforing {
  vehicleId: number;
  dato: string;
  datoPresisjon: DatoPresisjon;
  belop: number; // øre
}

export interface AarRad {
  aar: number;
  /** Utgifter med sikker eller omtrentlig dato i året */
  drift: number;
  /** Del av drift som er anslått (presisjon måned/år/eierperiode) */
  driftAnslatt: number;
  /** Fordelt verditap */
  verditap: number;
  /** true når verditapet inkluderer estimat for aktiv bil */
  verditapEstimat: boolean;
  /** Omregistreringsavgift for biler kjøpt i året */
  avgift: number;
  totalt: number;
  perBil: Record<number, { drift: number; verditap: number; avgift: number }>;
}

export interface KostnadPerAar {
  aar: AarRad[];
  /** Beløp som ikke kan plasseres i et år fordi bilen mangler kjøpsdato (eierperiode-presisjon og omregistreringsavgift) */
  ufordelt: number;
}

/** Andel av en periode [fra, til] (inklusiv) som faller i hvert kalenderår. */
export function fordelPaaAar(fra: string, til: string): Map<number, number> {
  const res = new Map<number, number>();
  const total = dagerMellom(fra, til) + 1;
  if (total <= 0) return res;
  const fraAar = Number(fra.slice(0, 4));
  const tilAar = Number(til.slice(0, 4));
  for (let a = fraAar; a <= tilAar; a++) {
    const start = a === fraAar ? fra : `${a}-01-01`;
    const slutt = a === tilAar ? til : `${a}-12-31`;
    res.set(a, (dagerMellom(start, slutt) + 1) / total);
  }
  return res;
}

export function kostnadPerAar(biler: ReadonlyArray<PeriodeBil>, oppforinger: ReadonlyArray<PeriodeOppforing>, idag: string): KostnadPerAar {
  const rader = new Map<number, AarRad>();
  const rad = (aar: number): AarRad => {
    let r = rader.get(aar);
    if (!r) {
      r = { aar, drift: 0, driftAnslatt: 0, verditap: 0, verditapEstimat: false, avgift: 0, totalt: 0, perBil: {} };
      rader.set(aar, r);
    }
    return r;
  };
  const leggTil = (aar: number, vehicleId: number, felt: "drift" | "verditap" | "avgift", belop: number, anslatt = false) => {
    const r = rad(aar);
    r[felt] += belop;
    if (felt === "drift" && anslatt) r.driftAnslatt += belop;
    const pb = (r.perBil[vehicleId] ??= { drift: 0, verditap: 0, avgift: 0 });
    pb[felt] += belop;
  };

  const bilMap = new Map(biler.map((b) => [b.id, b]));
  let ufordelt = 0;

  for (const e of oppforinger) {
    if (e.datoPresisjon !== "eierperiode") {
      leggTil(Number(e.dato.slice(0, 4)), e.vehicleId, "drift", e.belop, e.datoPresisjon !== "dag");
      continue;
    }
    const b = bilMap.get(e.vehicleId);
    if (!b?.kjopsdato) {
      ufordelt += e.belop;
      continue;
    }
    for (const [aar, andel] of fordelPaaAar(b.kjopsdato, b.salgsdato ?? idag)) {
      leggTil(aar, e.vehicleId, "drift", e.belop * andel, true);
    }
  }

  for (const b of biler) {
    if (!b.avgift) continue;
    if (b.kjopsdato) leggTil(Number(b.kjopsdato.slice(0, 4)), b.id, "avgift", b.avgift);
    else ufordelt += b.avgift;
  }

  for (const b of biler) {
    if (b.verditap == null || !b.kjopsdato) continue;
    for (const [aar, andel] of fordelPaaAar(b.kjopsdato, b.salgsdato ?? idag)) {
      leggTil(aar, b.id, "verditap", b.verditap * andel);
      if (!b.salgsdato) rad(aar).verditapEstimat = true;
    }
  }

  const aar = [...rader.values()]
    .map((r) => ({ ...r, totalt: r.drift + r.verditap + r.avgift }))
    .sort((a, b) => b.aar - a.aar);
  return { aar, ufordelt };
}
