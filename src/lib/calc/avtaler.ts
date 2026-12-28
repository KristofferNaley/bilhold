/**
 * Forsikringsavtaler etter hverandre: hvilken som gjelder på en dato, og km ved start og slutt.
 * Rene funksjoner; datoer som ÅÅÅÅ-MM-DD. `tilDato` er siste dag avtalen gjelder.
 */
import { leggTilDager, leggTilMnd } from "../dato";
import { kmPaaDato, ryddAvlesninger, type Avlesning } from "./kmPerAar";

export interface AvtalePeriode {
  id: number;
  fraDato: string | null;
  tilDato: string | null;
  startKm: number | null;
  sluttKm: number | null;
  fornyelse: string | null;
}

export type Avtalestatus = "kommende" | "gjeldende" | "avsluttet";

export interface AvtaleKm {
  km: number;
  /** true når tallet er regnet ut mellom to avlesninger, ikke oppgitt eller lest av på dagen */
  anslag: boolean;
}

/** Nyeste avtale først. Ukjent startdato regnes som eldst. */
export const sorterAvtaler = <T extends AvtalePeriode>(a: ReadonlyArray<T>): T[] => [...a].sort((x, y) => ((x.fraDato ?? "") < (y.fraDato ?? "") ? 1 : -1));

export function avtalestatus(a: Pick<AvtalePeriode, "fraDato" | "tilDato">, idag: string): Avtalestatus {
  if (a.fraDato && a.fraDato > idag) return "kommende";
  return a.tilDato && a.tilDato < idag ? "avsluttet" : "gjeldende";
}

export function gjeldendeAvtale<T extends AvtalePeriode>(avtaler: ReadonlyArray<T>, idag: string): T | null {
  return sorterAvtaler(avtaler).find((a) => avtalestatus(a, idag) === "gjeldende") ?? null;
}

/** Fornyelsesdatoen, eller ett år etter start når den ikke er oppgitt. */
export function fornyelseFor(a: Pick<AvtalePeriode, "fraDato" | "fornyelse">): string | null {
  return a.fornyelse ?? (a.fraDato ? leggTilMnd(a.fraDato, 12) : null);
}

export interface AvtaleMedKm<T extends AvtalePeriode> {
  avtale: T;
  status: Avtalestatus;
  start: AvtaleKm | null;
  /** Bare for avsluttede avtaler, eller når den er oppgitt */
  slutt: AvtaleKm | null;
  /** Km kjørt under avtalen, frem til slutt eller siste avlesning. `null` når grunnlaget mangler. */
  kjort: number | null;
}

/**
 * Alle avtaler, nyeste først, med km ved start og slutt. Rekkefølge for hvert tall: det brukeren har oppgitt,
 * tallet på naboavtalen når de henger sammen (slutt = neste start), ellers avlesningene. Aldri ekstrapolert.
 */
export function avtalerMedKm<T extends AvtalePeriode>(avtaler: ReadonlyArray<T>, avlesninger: ReadonlyArray<Avlesning>, idag: string): AvtaleMedKm<T>[] {
  const avl = ryddAvlesninger(avlesninger);
  const paaDato = (d: string): AvtaleKm | null => {
    const v = kmPaaDato(avl, d);
    return v == null ? null : { km: Math.round(v), anslag: !avl.some((a) => a.dato === d) };
  };
  const oppgitt = (km: number | null | undefined): AvtaleKm | null => (km == null ? null : { km, anslag: false });
  const nyesteForst = sorterAvtaler(avtaler);
  return nyesteForst.map((a, i) => {
    const status = avtalestatus(a, idag);
    const neste = nyesteForst[i - 1];
    const forrige = nyesteForst[i + 1];
    const forrigeHengerSammen = !!a.fraDato && !!forrige?.tilDato && leggTilDager(forrige.tilDato, 1) === a.fraDato;
    const nesteHengerSammen = !!a.tilDato && neste?.fraDato === leggTilDager(a.tilDato, 1);
    const start = oppgitt(a.startKm) ?? (forrigeHengerSammen ? oppgitt(forrige.sluttKm) : null) ?? (a.fraDato ? paaDato(a.fraDato) : null);
    const slutt =
      oppgitt(a.sluttKm) ??
      (nesteHengerSammen ? oppgitt(neste.startKm) : null) ??
      (status === "avsluttet" && a.tilDato ? (paaDato(leggTilDager(a.tilDato, 1)) ?? paaDato(a.tilDato)) : null);
    const siste = avl[avl.length - 1];
    const naa = slutt?.km ?? (status === "gjeldende" && siste && (!a.fraDato || siste.dato >= a.fraDato) ? siste.km : null);
    return { avtale: a, status, start, slutt, kjort: start && naa != null && naa >= start.km ? naa - start.km : null };
  });
}
