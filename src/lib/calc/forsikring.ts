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
  /** Datoen prognosen går til: fornyelsen, eller avtalens slutt når den kommer først */
  slutt: string;
  /** Start på inneværende forsikringsår (fornyelse minus 12 mnd), men aldri før avtalen startet */
  aarStart: string;
  /** Km-stand ved `aarStart`, eller null når den ikke er kjent */
  startKm: number | null;
  /** Km kjørt i inneværende forsikringsår frem til siste avlesning */
  kmHittil: number;
  /** true når avlesningene ikke går helt tilbake til årsstart (kmHittil er da en nedre grense) */
  delvis: boolean;
  /** Km per dag, lineært ut fra siste 12 mnd */
  kmPerDag: number;
  /** Forventet km ved `slutt` */
  forventetVedFornyelse: number;
  /** true når grensen allerede er nådd */
  alleredeNadd: boolean;
  /** Dato grensen nås (null hvis allerede nådd eller kmPerDag er 0) */
  grenseNaas: string | null;
  /** true når grensen nås før (eller på) `slutt` */
  naasFoerFornyelse: boolean;
}

/**
 * Prognose for når km-grensen nås før fornyelsesdato. Lineær: km per dag siste 12 mnd,
 * lagt oppå km kjørt hittil i inneværende forsikringsår (fornyelse − 12 mnd → fornyelse).
 * Med `fra` telles bare km etter at avtalen startet, så km under en tidligere avtale aldri regnes med.
 */
export function prognoseGrense(i: {
  avlesninger: ReadonlyArray<Avlesning>;
  grense: number;
  fornyelse: string;
  idag: string;
  /** Km-stand da avtaleperioden startet. Når den er oppgitt, brukes den i stedet for å lete i avlesningene. */
  startKm?: number | null;
  /** Dato avtalen startet. Er den fornyet siden, gjelder ikke `startKm` lenger, og årets start leses av avlesningene. */
  fra?: string | null;
  /** Siste dag avtalen gjelder, når den er sagt opp. Prognosen stopper der hvis det er før fornyelsen. */
  til?: string | null;
}): Prognose | null {
  const avl = ryddAvlesninger(i.avlesninger);
  const k12 = kmSiste12Mnd(avl);
  if (avl.length === 0 || i.grense <= 0) return null;
  const siste = avl[avl.length - 1]!;
  const fornyelse = nesteFornyelse(i.fornyelse, i.idag);
  const slutt = i.til && i.til < fornyelse ? i.til : fornyelse;
  const forsikringsaar = leggTilMnd(fornyelse, -12);
  const harStart = i.startKm != null && (!i.fra || i.fra >= forsikringsaar);
  if (!k12 && !harStart) return null;
  const aarStart = i.fra && i.fra > forsikringsaar ? i.fra : forsikringsaar;
  const delvis = harStart ? false : avl[0]!.dato > aarStart;
  // Ingen avlesning etter årsstart: ingenting er målt kjørt ennå
  const kjentStart = harStart ? i.startKm! : delvis ? null : kmPaaDato(avl, aarStart);
  const startKm = kjentStart ?? (delvis ? avl[0]!.km : siste.km);
  const kmHittil = Math.max(0, Math.round(siste.km - startKm));
  const kmPerDag = k12 ? k12.km / Math.max(1, dagerMellom(k12.fraDato, k12.tilDato)) : kmHittil / Math.max(1, dagerMellom(aarStart, siste.dato));
  // Fra siste avlesning, ikke fra i dag: det er der kmHittil slutter. Er den fra før årsstart, telles det fra årsstart.
  const maalt = siste.dato > aarStart ? siste.dato : aarStart;
  const dagerIgjen = Math.max(0, dagerMellom(maalt, slutt));
  const forventet = Math.round(kmHittil + kmPerDag * dagerIgjen);
  const alleredeNadd = kmHittil >= i.grense;
  const grenseNaas = alleredeNadd || kmPerDag <= 0 ? null : leggTilDager(maalt, Math.ceil((i.grense - kmHittil) / kmPerDag));
  return {
    fornyelse,
    slutt,
    aarStart,
    startKm: kjentStart == null ? null : Math.round(kjentStart),
    kmHittil,
    delvis,
    kmPerDag,
    forventetVedFornyelse: forventet,
    alleredeNadd,
    grenseNaas,
    naasFoerFornyelse: alleredeNadd || (grenseNaas != null && grenseNaas <= slutt),
  };
}
