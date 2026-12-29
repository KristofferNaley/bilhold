/**
 * Månedsvisningen på Kostnader: én kolonne per måned (eller per år for hele eierperioden) og én linje per post.
 * Rene funksjoner; datoer som ÅÅÅÅ-MM-DD, beløp i øre.
 */
import { etAarTilbake } from "./calc/kostnadsgrupper";
import { MND_KORT, MND_LANG } from "./format";
import type { Kategori } from "./kategorier";
import { iPeriode, type KostnadRad, type Periode } from "./kostnader";

/** Faste løper også når bilen står, bruk følger kjøringen, resten er enkelthendelser. */
export const POSTGRUPPER = ["faste", "bruk", "verksted"] as const;
export type Postgruppe = (typeof POSTGRUPPER)[number];
export const POSTGRUPPE_NAVN: Record<Postgruppe, string> = { faste: "Faste", bruk: "Bruk", verksted: "Verksted og dekk" };

/** Rekkefølgen er rekkefølgen i tabellen. Bompenger og parkering har hver sin linje. */
export const POSTGRUPPE: Record<Kategori, Postgruppe> = {
  forsikring: "faste",
  aarsavgift: "faste",
  garasjeleie: "faste",
  abonnement: "faste",
  bompenger: "bruk",
  parkering: "bruk",
  lading: "bruk",
  drivstoff: "bruk",
  service: "verksted",
  reparasjon: "verksted",
  dekk: "verksted",
  eu_kontroll: "verksted",
  tilbehor: "verksted",
  annet: "verksted",
};
const REKKEFOLGE = Object.keys(POSTGRUPPE) as Kategori[];

export interface Kolonne {
  /** ÅÅÅÅ-MM eller ÅÅÅÅ */
  nokkel: string;
  kort: string;
  lang: string;
  grupper: Record<Postgruppe, number>;
  sum: number;
  antall: number;
}

export interface Post {
  kategori: Kategori;
  gruppe: Postgruppe;
  /** Ett beløp per kolonne */
  belop: number[];
  /** Med i summen, men uten kjent måned */
  udatert: number;
  sum: number;
}

export interface Oversikt {
  kolonner: Kolonne[];
  poster: Post[];
  grupper: Record<Postgruppe, number>;
  sum: number;
  udatert: number;
}

const tomme = (): Record<Postgruppe, number> => ({ faste: 0, bruk: 0, verksted: 0 });

function maaneder(fra: string, til: string): string[] {
  const ut: string[] = [];
  for (let y = Number(fra.slice(0, 4)), m = Number(fra.slice(5, 7)); ; m++) {
    if (m > 12) [y, m] = [y + 1, 1];
    const n = `${y}-${String(m).padStart(2, "0")}`;
    if (n > til) return ut;
    ut.push(n);
  }
}

/** Kolonnen en oppføring hører til. null når datoen er for grov. */
export function kolonneFor(r: Pick<KostnadRad, "dato" | "datoPresisjon">, p: Periode): string | null {
  if (r.datoPresisjon === "eierperiode") return null;
  if (p.type === "alle") return r.dato.slice(0, 4);
  return r.datoPresisjon === "aar" ? null : r.dato.slice(0, 7);
}

export function lagOversikt(alle: readonly KostnadRad[], p: Periode, idag: string): Oversikt {
  const rader = alle.filter((r) => iPeriode(r.dato, p, idag));
  let nokler: string[];
  if (p.type === "aar") nokler = maaneder(`${p.aar}-01`, `${p.aar}-12`);
  else if (p.type === "12m") nokler = maaneder(etAarTilbake(idag), idag.slice(0, 7));
  else {
    const aar = rader.flatMap((r) => (kolonneFor(r, p) ? [Number(r.dato.slice(0, 4))] : []));
    const fra = Math.min(...aar);
    nokler = aar.length ? Array.from({ length: Math.max(...aar) - fra + 1 }, (_, i) => String(fra + i)) : [];
  }
  const kolonner: Kolonne[] = nokler.map((nokkel) => {
    const mnd = Number(nokkel.slice(5)) - 1;
    const felles = { nokkel, grupper: tomme(), sum: 0, antall: 0 };
    return mnd < 0 ? { ...felles, kort: nokkel, lang: nokkel } : { ...felles, kort: p.type === "12m" && (mnd === 0 || nokkel === nokler[0]) ? `${MND_KORT[mnd]} ${nokkel.slice(2, 4)}` : MND_KORT[mnd]!, lang: `${MND_LANG[mnd]} ${nokkel.slice(0, 4)}` };
  });
  const plass = new Map(nokler.map((n, i) => [n, i]));
  const poster = new Map<Kategori, Post>();
  const grupper = tomme();
  let sum = 0;
  let udatert = 0;
  for (const r of rader) {
    const gruppe = POSTGRUPPE[r.kategori];
    const post = poster.get(r.kategori) ?? { kategori: r.kategori, gruppe, belop: nokler.map(() => 0), udatert: 0, sum: 0 };
    poster.set(r.kategori, post);
    post.sum += r.belop;
    grupper[gruppe] += r.belop;
    sum += r.belop;
    const i = plass.get(kolonneFor(r, p) ?? "");
    if (i === undefined) {
      post.udatert += r.belop;
      udatert += r.belop;
      continue;
    }
    post.belop[i]! += r.belop;
    const k = kolonner[i]!;
    k.grupper[gruppe] += r.belop;
    k.sum += r.belop;
    k.antall += 1;
  }
  return { kolonner, poster: REKKEFOLGE.flatMap((k) => poster.get(k) ?? []), grupper, sum, udatert };
}

/** Kolonnen som er valgt i adressen, ellers den siste med utgifter. */
export function valgtKolonne(o: Oversikt, valg: string | undefined): Kolonne | null {
  return o.kolonner.find((k) => k.nokkel === valg) ?? o.kolonner.findLast((k) => k.antall > 0) ?? null;
}

export interface Kolonnepost {
  kategori: Kategori;
  belop: number;
  rader: KostnadRad[];
}

/** Postene i én kolonne, i samme rekkefølge som tabellen. */
export function posterIKolonne(rader: readonly KostnadRad[], p: Periode, idag: string, nokkel: string): Kolonnepost[] {
  const i = rader.filter((r) => iPeriode(r.dato, p, idag) && kolonneFor(r, p) === nokkel);
  return REKKEFOLGE.flatMap((kategori) => {
    const egne = i.filter((r) => r.kategori === kategori);
    return egne.length ? [{ kategori, belop: egne.reduce((a, r) => a + r.belop, 0), rader: egne }] : [];
  });
}

/** Summen for en måned (ÅÅÅÅ-MM) eller et år, uansett valgt periode. null når ingenting er ført. */
export function samletIKolonne(rader: readonly KostnadRad[], nokkel: string): number | null {
  const p: Periode = nokkel.length === 4 ? { type: "alle" } : { type: "aar", aar: Number(nokkel.slice(0, 4)) };
  const egne = rader.filter((r) => kolonneFor(r, p) === nokkel);
  return egne.length ? egne.reduce((a, r) => a + r.belop, 0) : null;
}
