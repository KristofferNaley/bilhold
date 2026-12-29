/**
 * Hva en forsikringsavtale koster per trekk, og hvilke trekk som alt er ført for hånd.
 * Rene funksjoner; datoer som ÅÅÅÅ-MM-DD, beløp i øre.
 */
import { leggTilMnd } from "../dato";
import { MND_PER_PERIODE } from "../gjentakende";
import type { Betalingsfrekvens, DatoPresisjon } from "../kategorier";

export interface Avtalepris {
  /** Øre per år */
  premie: number;
  betaling: Betalingsfrekvens;
  tfaBelop: number | null;
  tfaFrekvens: Betalingsfrekvens | null;
  tfaIPremien: boolean;
}

/** Avgiften per trekk når den kommer i tillegg til premien. Er den med i premien, er tillegget 0. */
export const avgiftITillegg = (a: Omit<Avtalepris, "premie">): number =>
  !a.tfaIPremien && a.tfaBelop && a.tfaFrekvens ? Math.round((a.tfaBelop * MND_PER_PERIODE[a.betaling]) / MND_PER_PERIODE[a.tfaFrekvens]) : 0;

/** Det brukeren betaler per trekk: premien og avgiften som ett beløp. */
export const avtaleTrekk = (a: Avtalepris): number => Math.round((a.premie * MND_PER_PERIODE[a.betaling]) / 12) + avgiftITillegg(a);

/** Siste dag en oppføring kan gjelde, ut fra datopresisjonen. */
const sluttPaa = (e: { dato: string; datoPresisjon: DatoPresisjon }) =>
  e.datoPresisjon === "maaned" ? `${e.dato.slice(0, 7)}-31` : e.datoPresisjon === "aar" ? `${e.dato.slice(0, 4)}-12-31` : e.dato;

/** Hvor langt utgifter ført for hånd dekker avtaleperioden. «I eierperioden» sier ikke når, og teller ikke. */
export function dekketTil(manuelle: ReadonlyArray<{ dato: string; datoPresisjon: DatoPresisjon }>, fra: string, til: string | null): string | null {
  const slutter = manuelle.filter((e) => e.datoPresisjon !== "eierperiode" && (!til || e.dato <= til)).map(sluttPaa).filter((d) => d >= fra);
  return slutter.length ? slutter.reduce((a, b) => (a > b ? a : b)) : null;
}

/** Første trekk etter `dekket`, i samme rytme som `start`. */
export function foersteUdekkede(start: string, betaling: Betalingsfrekvens, dekket: string | null): string {
  let d = start;
  for (let i = 1; dekket && d <= dekket; i++) d = leggTilMnd(start, i * MND_PER_PERIODE[betaling]);
  return d;
}
