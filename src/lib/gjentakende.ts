/**
 * Gjentakende poster: hvilke perioder som skal ha en oppføring. Ren logikk; databasen sørger for
 * at samme (post, periode) aldri lagres to ganger (unik indeks), så kjøring flere ganger er trygt.
 */
import { leggTilMnd } from "./dato";
import type { Betalingsfrekvens } from "./kategorier";

export const MND_PER_PERIODE: Record<Betalingsfrekvens, number> = { maanedlig: 1, kvartalsvis: 3, aarlig: 12 };

export interface PostPeriodeInput {
  frekvens: Betalingsfrekvens;
  startDato: string;
  sluttDato: string | null;
  aktiv: boolean;
}

/**
 * Startdatoene for alle perioder som har startet på eller før `idag` (og ikke etter sluttdato).
 * Regnes alltid fra startdatoen (ikke fra forrige periode), så 31. januar gir 28./29. feb og så 31. mars igjen.
 */
export function perioderTil(post: PostPeriodeInput, idag: string): string[] {
  if (!post.aktiv) return [];
  const steg = MND_PER_PERIODE[post.frekvens];
  const slutt = post.sluttDato && post.sluttDato < idag ? post.sluttDato : idag;
  const res: string[] = [];
  for (let i = 0; ; i++) {
    const d = leggTilMnd(post.startDato, i * steg);
    if (d > slutt) break;
    res.push(d);
    if (i > 12 * 100) break; // sikring mot feil data
  }
  return res;
}

/** Perioder som mangler, gitt de som allerede finnes. */
export function manglendePerioder(post: PostPeriodeInput, eksisterende: Iterable<string>, idag: string): string[] {
  const har = new Set(eksisterende);
  return perioderTil(post, idag).filter((p) => !har.has(p));
}

/** Beløp per år for en post, til «Faste kostnader neste 90 dager» og sammenligning. */
export function aarsbelop(belop: number, frekvens: Betalingsfrekvens): number {
  return belop * (12 / MND_PER_PERIODE[frekvens]);
}

/** Perioder som starter i intervallet (fra, til], f.eks. neste 90 dager. */
export function perioderIVindu(post: PostPeriodeInput, fra: string, til: string): string[] {
  if (!post.aktiv) return [];
  const steg = MND_PER_PERIODE[post.frekvens];
  const res: string[] = [];
  for (let i = 0; i <= 12 * 100; i++) {
    const d = leggTilMnd(post.startDato, i * steg);
    if (d > til || (post.sluttDato && d > post.sluttDato)) break;
    if (d > fra) res.push(d);
  }
  return res;
}
