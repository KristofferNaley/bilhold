/**
 * Estimert kjørelengde per år, til bruk for blant annet forsikring.
 * Rene funksjoner; datoer som ÅÅÅÅ-MM-DD.
 */
import { dagerMellom, leggTilMnd } from "../dato";

export interface Avlesning {
  dato: string;
  km: number;
}

export type Grunnlag = "siste_12_mnd" | "eierperiode";

export interface KmEstimat {
  kmPerAar: number;
  grunnlag: Grunnlag;
  fraDato: string;
  tilDato: string;
  /** km kjørt i perioden som estimatet bygger på */
  km: number;
  dager: number;
}

/** Minste periode før vi tør å estimere noe. */
export const MIN_DAGER = 30;
const DAGER_PER_AAR = 365.25;

/** Sorterer etter dato og fjerner avlesninger som går baklengs i km (feilregistreringer). */
export function ryddAvlesninger(avl: ReadonlyArray<Avlesning>): Avlesning[] {
  const sortert = [...avl].sort((a, b) => (a.dato === b.dato ? a.km - b.km : a.dato < b.dato ? -1 : 1));
  const res: Avlesning[] = [];
  for (const a of sortert) {
    const forrige = res[res.length - 1];
    if (forrige && a.km < forrige.km) continue;
    if (forrige && a.dato === forrige.dato) res[res.length - 1] = a;
    else res.push(a);
  }
  return res;
}

/** Km-stand på en dato, lineært interpolert mellom nærmeste avlesninger. `null` utenfor intervallet. */
export function kmPaaDato(avl: ReadonlyArray<Avlesning>, dato: string): number | null {
  for (let i = 0; i < avl.length; i++) {
    const a = avl[i]!;
    if (a.dato === dato) return a.km;
    if (a.dato > dato) {
      const f = avl[i - 1];
      if (!f) return null;
      const andel = dagerMellom(f.dato, dato) / dagerMellom(f.dato, a.dato);
      return f.km + (a.km - f.km) * andel;
    }
  }
  return null;
}

function estimat(fra: Avlesning, til: Avlesning, grunnlag: Grunnlag): KmEstimat | null {
  const dager = dagerMellom(fra.dato, til.dato);
  if (dager < MIN_DAGER) return null;
  const km = til.km - fra.km;
  return { kmPerAar: Math.round((km / dager) * DAGER_PER_AAR), grunnlag, fraDato: fra.dato, tilDato: til.dato, km: Math.round(km), dager };
}

/**
 * Estimert km per år.
 * - Har vi data som dekker minst 12 måneder før siste avlesning, brukes de siste 12 månedene (best for forsikring).
 * - Ellers brukes hele perioden fra første til siste avlesning.
 * `null` hvis avlesningene spenner over mindre enn 30 dager.
 */
export function kmPerAar(avlesninger: ReadonlyArray<Avlesning>): KmEstimat | null {
  const avl = ryddAvlesninger(avlesninger);
  if (avl.length < 2) return null;
  const forste = avl[0]!;
  const siste = avl[avl.length - 1]!;
  const ettAarFor = leggTilMnd(siste.dato, -12);
  if (forste.dato <= ettAarFor) {
    const kmDaa = kmPaaDato(avl, ettAarFor)!;
    return estimat({ dato: ettAarFor, km: kmDaa }, siste, "siste_12_mnd");
  }
  return estimat(forste, siste, "eierperiode");
}

/** Snitt over hele eierperioden (første til siste avlesning). */
export function kmPerAarHele(avlesninger: ReadonlyArray<Avlesning>): KmEstimat | null {
  const avl = ryddAvlesninger(avlesninger);
  if (avl.length < 2) return null;
  return estimat(avl[0]!, avl[avl.length - 1]!, "eierperiode");
}

/** Vanlige kjørelengdegrenser hos norske forsikringsselskaper. Varierer mellom selskaper. */
export const FORSIKRINGSGRENSER = [8_000, 12_000, 16_000, 20_000, 25_000, 30_000, 40_000] as const;

export interface Forsikringsforslag {
  /** Minste vanlige grense som dekker estimatet, eller null hvis over alle */
  grense: number | null;
  /** true når estimatet er innenfor 10 % av grensen – vurder neste trinn */
  naerGrensen: boolean;
  nesteGrense: number | null;
}

export function forsikringsgrense(kmPerAarEstimat: number): Forsikringsforslag {
  const i = FORSIKRINGSGRENSER.findIndex((g) => g >= kmPerAarEstimat);
  if (i < 0) return { grense: null, naerGrensen: false, nesteGrense: null };
  const grense = FORSIKRINGSGRENSER[i]!;
  return { grense, naerGrensen: kmPerAarEstimat > grense * 0.9, nesteGrense: FORSIKRINGSGRENSER[i + 1] ?? null };
}
