/** Rolleregler for tilgang til en bil. Rene funksjoner, ingen database. */
export type Rolle = "eier" | "redigerer" | "leser";
export type Nivaa = "les" | "skriv" | "eier";

const RANG: Record<Rolle, number> = { leser: 1, redigerer: 2, eier: 3 };
const KREVER: Record<Nivaa, number> = { les: 1, skriv: 2, eier: 3 };

/**
 * - les: se bilen og alt på den
 * - skriv: legge inn og endre oppføringer, km, verdier, påminnelser, bilder, redigere bilen
 * - eier: slette bilen (og senere: dele den med andre)
 */
export function harTilgang(rolle: Rolle | null | undefined, nivaa: Nivaa): boolean {
  return rolle != null && RANG[rolle] >= KREVER[nivaa];
}

export const kanSkrive = (r: Rolle | null | undefined) => harTilgang(r, "skriv");
export const erEier = (r: Rolle | null | undefined) => harTilgang(r, "eier");
