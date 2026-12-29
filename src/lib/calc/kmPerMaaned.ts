/**
 * Km kjørt per kalendermåned, regnet ut fra avlesningene. Rene funksjoner; datoer som ÅÅÅÅ-MM-DD.
 * Måneden deles ved lineær interpolering mellom avlesningene, så den er bare så god som avlesningene er tette.
 */
import { dagerMellom, leggTilMnd } from "../dato";
import { forsikringsgrense, kmPaaDato, ryddAvlesninger, type Avlesning, type KmEstimat } from "./kmPerAar";

/** Går det lenger enn dette mellom to avlesninger, er fordelingen på månedene imellom et anslag. */
export const MAKS_DAGER_MELLOM = 45;

export interface KmMaaned {
  /** ÅÅÅÅ-MM */
  maaned: string;
  /** `null` når ingen avlesninger dekker måneden */
  km: number | null;
  /** true når avlesningene er for spredte til å vite hvordan km fordelte seg på månedene */
  anslag: boolean;
  /** true når avlesningene bare dekker en del av måneden (første og siste måned) */
  delvis: boolean;
}

/** Måneden `antall` måneder etter (negativt = før), som ÅÅÅÅ-MM. */
export const flyttMaaned = (maaned: string, antall: number) => leggTilMnd(`${maaned}-01`, antall).slice(0, 7);

/** Alle måneder fra og med `fra` til og med `til` (ÅÅÅÅ-MM), eldst først. */
export function kmPerMaaned(avlesninger: ReadonlyArray<Avlesning>, fra: string, til: string): KmMaaned[] {
  const avl = ryddAvlesninger(avlesninger);
  const res: KmMaaned[] = [];
  for (let maaned = fra; maaned <= til; maaned = flyttMaaned(maaned, 1)) res.push(enMaaned(avl, maaned));
  return res;
}

function enMaaned(avl: Avlesning[], maaned: string): KmMaaned {
  const start = `${maaned}-01`;
  const slutt = leggTilMnd(start, 1);
  const forste = avl[0]?.dato;
  const siste = avl[avl.length - 1]?.dato;
  const a = forste && forste > start ? forste : start;
  const b = siste && siste < slutt ? siste : slutt;
  if (!forste || !siste || a >= b) return { maaned, km: null, anslag: false, delvis: false };
  return {
    maaned,
    // Avrundes ved månedsskiftet, så månedene alltid summerer til det som er kjørt
    km: Math.round(kmPaaDato(avl, b)!) - Math.round(kmPaaDato(avl, a)!),
    anslag: avl.some((x, i) => i > 0 && x.dato > a && avl[i - 1]!.dato < b && dagerMellom(avl[i - 1]!.dato, x.dato) > MAKS_DAGER_MELLOM),
    delvis: a > start || b < slutt,
  };
}

export interface KmAar {
  aar: number;
  /** Alltid 12, januar først */
  maaneder: KmMaaned[];
  sum: number;
}

/** Ett år per rad, nyeste først, så samme måned kan sammenlignes fra år til år. */
export function kmPerAarOgMaaned(avlesninger: ReadonlyArray<Avlesning>): KmAar[] {
  const avl = ryddAvlesninger(avlesninger);
  if (avl.length < 2) return [];
  const res: KmAar[] = [];
  for (let aar = Number(avl[avl.length - 1]!.dato.slice(0, 4)); aar >= Number(avl[0]!.dato.slice(0, 4)); aar--) {
    const maaneder = kmPerMaaned(avl, `${aar}-01`, `${aar}-12`);
    if (maaneder.some((m) => m.km != null)) res.push({ aar, maaneder, sum: maaneder.reduce((s, m) => s + (m.km ?? 0), 0) });
  }
  return res;
}

export type Grensevurdering = { type: "for_lav" | "kan_senkes"; forslag: number | null } | { type: "passer" };

/**
 * Passer km-grensen i avtalen til det som kjøres? Å gå ned foreslås bare når et helt år er dekket,
 * siden et halvt år kan være sommer- eller vinterhalvåret.
 */
export function vurderGrense(estimat: KmEstimat, grense: number): Grensevurdering {
  const f = forsikringsgrense(estimat.kmPerAar);
  if (estimat.kmPerAar > grense) return { type: "for_lav", forslag: f.grense };
  // Nær en grense er det tryggest å bli på trinnet over
  const lavest = f.naerGrensen ? f.nesteGrense : f.grense;
  if (estimat.grunnlag === "siste_12_mnd" && lavest != null && lavest < grense) return { type: "kan_senkes", forslag: lavest };
  return { type: "passer" };
}
