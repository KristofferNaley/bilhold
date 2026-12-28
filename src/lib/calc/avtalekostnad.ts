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

/** Beløp per trekk. Er avgiften del av premien, trekkes den fra, så summen av de to er det brukeren betaler. */
export function avtaleKostnad(a: Avtalepris): { forsikring: number; avgift: number } {
  const mnd = MND_PER_PERIODE[a.betaling];
  const trekk = Math.round((a.premie * mnd) / 12);
  const avgift = a.tfaBelop && a.tfaFrekvens ? Math.round((a.tfaBelop * mnd) / MND_PER_PERIODE[a.tfaFrekvens]) : 0;
  return { forsikring: a.tfaIPremien ? trekk - avgift : trekk, avgift };
}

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
