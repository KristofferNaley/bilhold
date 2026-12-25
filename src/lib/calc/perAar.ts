/**
 * Kostnad per kalenderår på tvers av bilparken, til tidslinjen.
 * - Oppføringer med eksakt dato, måned eller år havner i sitt år.
 * - Oppføringer med presisjon "eierperiode" fordeles jevnt (per dag) over eierperioden.
 * - Verditapet fordeles jevnt (per dag) over eierperioden. For aktive biler er det et estimat.
 * Rene funksjoner; datoer som ÅÅÅÅ-MM-DD.
 */
import { dagerMellom } from "../dato";
import type { DatoPresisjon } from "../kategorier";

export interface PeriodeBil {
  id: number;
  kjopsdato: string | null;
  salgsdato: string | null;
  verditap: number | null; // øre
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
  totalt: number;
  perBil: Record<number, { drift: number; verditap: number }>;
}

export interface KostnadPerAar {
  aar: AarRad[];
  /** Utgifter som ikke kan plasseres i et år (eierperiode-presisjon på bil uten kjøpsdato) */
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
      r = { aar, drift: 0, driftAnslatt: 0, verditap: 0, verditapEstimat: false, totalt: 0, perBil: {} };
      rader.set(aar, r);
    }
    return r;
  };
  const leggTil = (aar: number, vehicleId: number, felt: "drift" | "verditap", belop: number, anslatt = false) => {
    const r = rad(aar);
    r[felt] += belop;
    if (felt === "drift" && anslatt) r.driftAnslatt += belop;
    const pb = (r.perBil[vehicleId] ??= { drift: 0, verditap: 0 });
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
    if (b.verditap == null || !b.kjopsdato) continue;
    for (const [aar, andel] of fordelPaaAar(b.kjopsdato, b.salgsdato ?? idag)) {
      leggTil(aar, b.id, "verditap", b.verditap * andel);
      if (!b.salgsdato) rad(aar).verditapEstimat = true;
    }
  }

  const aar = [...rader.values()]
    .map((r) => ({ ...r, totalt: r.drift + r.verditap }))
    .sort((a, b) => b.aar - a.aar);
  return { aar, ufordelt };
}
