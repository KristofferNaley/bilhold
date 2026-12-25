/**
 * Km-grense i forsikringen: km kjørt siste 12 måneder og prognose for når grensen nås.
 * Rene funksjoner; datoer som ÅÅÅÅ-MM-DD.
 */
import { dagerMellom, leggTilDager, leggTilMnd } from "../dato";
import { kmPaaDato, ryddAvlesninger, type Avlesning } from "./kmPerAar";

export interface Km12 {
  km: number;
  fraDato: string;
  tilDato: string;
}

/**
 * Km kjørt de siste 12 månedene frem til siste avlesning (ingen ekstrapolering forbi den).
 * `null` når avlesningene ikke dekker 12 måneder bakover, siden tallet da ville vært et estimat.
 */
export function kmSiste12Mnd(avlesninger: ReadonlyArray<Avlesning>): Km12 | null {
  const avl = ryddAvlesninger(avlesninger);
  if (avl.length < 2) return null;
  const siste = avl[avl.length - 1]!;
  const fra = leggTilMnd(siste.dato, -12);
  if (avl[0]!.dato > fra) return null;
  const kmFra = kmPaaDato(avl, fra);
  if (kmFra == null) return null;
  return { km: Math.round(siste.km - kmFra), fraDato: fra, tilDato: siste.dato };
}

/** Andel av grensen som er brukt (1 = 100 %). `null` uten grense eller med grense ≤ 0. */
export function grenseAndel(km: number, grense: number | null | undefined): number | null {
  return grense && grense > 0 ? km / grense : null;
}

/** Neste fornyelsesdato på eller etter `idag` (rulles frem i hele år hvis datoen er passert). */
export function nesteFornyelse(fornyelse: string, idag: string): string {
  let f = fornyelse;
  while (f < idag) f = leggTilMnd(f, 12);
  return f;
}

export interface Prognose {
  /** Fornyelsesdato prognosen gjelder for (neste fremover) */
  fornyelse: string;
  /** Start på inneværende forsikringsår (fornyelse minus 12 mnd) */
  aarStart: string;
  /** Km kjørt i inneværende forsikringsår frem til siste avlesning */
  kmHittil: number;
  /** true når avlesningene ikke går helt tilbake til årsstart (kmHittil er da en nedre grense) */
  delvis: boolean;
  /** Km per dag, lineært ut fra siste 12 mnd */
  kmPerDag: number;
  /** Forventet km ved fornyelse */
  forventetVedFornyelse: number;
  /** true når grensen allerede er nådd */
  alleredeNadd: boolean;
  /** Dato grensen nås (null hvis allerede nådd eller kmPerDag er 0) */
  grenseNaas: string | null;
  /** true når grensen nås før (eller på) fornyelsesdato */
  naasFoerFornyelse: boolean;
}

/**
 * Prognose for når km-grensen nås før fornyelsesdato. Lineær: km per dag siste 12 mnd,
 * lagt oppå km kjørt hittil i inneværende forsikringsår (fornyelse − 12 mnd → fornyelse).
 */
export function prognoseGrense(i: {
  avlesninger: ReadonlyArray<Avlesning>;
  grense: number;
  fornyelse: string;
  idag: string;
  /** Km-stand da avtaleperioden startet. Når den er oppgitt, brukes den i stedet for å lete i avlesningene. */
  startKm?: number | null;
}): Prognose | null {
  const avl = ryddAvlesninger(i.avlesninger);
  const k12 = kmSiste12Mnd(avl);
  const harStart = i.startKm != null;
  if ((!k12 && !harStart) || avl.length === 0 || i.grense <= 0) return null;
  const siste = avl[avl.length - 1]!;
  const fornyelse = nesteFornyelse(i.fornyelse, i.idag);
  const aarStart = leggTilMnd(fornyelse, -12);
  const delvis = harStart ? false : avl[0]!.dato > aarStart;
  const startKm = harStart ? i.startKm! : delvis ? avl[0]!.km : (kmPaaDato(avl, aarStart) ?? avl[0]!.km);
  const kmHittil = Math.max(0, Math.round(siste.km - startKm));
  const kmPerDag = k12 ? k12.km / Math.max(1, dagerMellom(k12.fraDato, k12.tilDato)) : kmHittil / Math.max(1, dagerMellom(aarStart, siste.dato));
  // Fra siste avlesning, ikke fra i dag: det er der kmHittil slutter
  const dagerIgjen = Math.max(0, dagerMellom(siste.dato, fornyelse));
  const forventet = Math.round(kmHittil + kmPerDag * dagerIgjen);
  const alleredeNadd = kmHittil >= i.grense;
  const grenseNaas = alleredeNadd || kmPerDag <= 0 ? null : leggTilDager(siste.dato, Math.ceil((i.grense - kmHittil) / kmPerDag));
  return {
    fornyelse,
    aarStart,
    kmHittil,
    delvis,
    kmPerDag,
    forventetVedFornyelse: forventet,
    alleredeNadd,
    grenseNaas,
    naasFoerFornyelse: alleredeNadd || (grenseNaas != null && grenseNaas <= fornyelse),
  };
}
