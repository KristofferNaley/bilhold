/**
 * Rene beregningsfunksjoner for bilhold. Ingen database, ingen klokke:
 * "i dag" sendes inn som parameter slik at alt kan testes.
 *
 * Alle beløp er i øre. `null` betyr "ikke beregnet" og skal vises slik i UI, aldri som 0.
 */
import { parseIso } from "../dato";
import type { Kategori } from "../kategorier";

export type Ore = number;

/** Hele måneder fra `fra` til `til`. Påbegynt måned telles ikke. Aldri negativ. */
export function eierperiodeMnd(fra: string, til: string): number {
  const a = parseIso(fra);
  const b = parseIso(til);
  let mnd = (b.y - a.y) * 12 + (b.m - a.m);
  if (b.d < a.d) mnd -= 1;
  return Math.max(0, mnd);
}

/** Sluttdato for eierperioden: salgsdato for solgt bil, ellers i dag. */
export function periodeSlutt(salgsdato: string | null, idag: string): string {
  return salgsdato ?? idag;
}

/** Nåværende km = høyeste km-avlesning. `null` hvis bilen ikke har noen avlesninger. */
export function naavaerendeKm(avlesninger: ReadonlyArray<{ km: number }>): number | null {
  if (avlesninger.length === 0) return null;
  return avlesninger.reduce((max, r) => (r.km > max ? r.km : max), -Infinity);
}

/** Kjørt km: (slutt_km eller nåværende km) minus start_km. `null` hvis en av dem mangler, eller slutt er lavere enn start. */
export function kjortKm(startKm: number | null, sluttEllerNaaKm: number | null): number | null {
  if (sluttEllerNaaKm == null || startKm == null) return null;
  const d = sluttEllerNaaKm - startKm;
  return d < 0 ? null : d;
}

/** Siste verdivurdering etter dato (ved lik dato: den sist i lista). */
export function sisteVerdivurdering(
  vurderinger: ReadonlyArray<{ dato: string; estimertVerdi: Ore }>,
): Ore | null {
  let beste: { dato: string; estimertVerdi: Ore } | null = null;
  for (const v of vurderinger) if (!beste || v.dato >= beste.dato) beste = v;
  return beste?.estimertVerdi ?? null;
}

export interface VerditapInput {
  kjopspris: Ore | null;
  salgsdato: string | null;
  salgspris: Ore | null;
  sisteVerdivurdering: Ore | null;
}

/**
 * Verditap. Solgt bil: kjøpspris − salgspris. Aktiv bil: kjøpspris − siste verdivurdering.
 * `null` når grunnlaget mangler (aktiv bil uten verdivurdering, eller solgt bil uten salgspris).
 */
export function verditap(i: VerditapInput): Ore | null {
  if (i.kjopspris == null) return null;
  if (i.salgsdato != null) return i.salgspris == null ? null : i.kjopspris - i.salgspris;
  return i.sisteVerdivurdering == null ? null : i.kjopspris - i.sisteVerdivurdering;
}

export function sumBelop(entries: ReadonlyArray<{ belop: Ore }>): Ore {
  return entries.reduce((s, e) => s + e.belop, 0);
}

/** Driftskostnad = sum av alle oppføringer (uten verditap). */
export const driftskostnad = sumBelop;

/** Omregistreringsavgiften som skal legges til totalen. 0 når den mangler, eller alt er med i driften som egen utgift. */
export function avgiftITillegg(b: { omregistreringsavgift?: Ore | null; omregistreringFortSomUtgift?: boolean }): Ore {
  return b.omregistreringFortSomUtgift ? 0 : (b.omregistreringsavgift ?? 0);
}

/** Totalkostnad = verditap + driftskostnad + omregistreringsavgift. `null` hvis verditap ikke er beregnet. */
export function totalkostnad(verditapOre: Ore | null, driftOre: Ore, avgiftOre: Ore = 0): Ore | null {
  return verditapOre == null ? null : verditapOre + driftOre + avgiftOre;
}

/** Øre per km. `null` ved manglende beløp eller 0/ukjent km (beskytter mot deling på 0). */
export function perKm(belop: Ore | null, km: number | null): number | null {
  if (belop == null || km == null || km <= 0) return null;
  return belop / km;
}

/** Øre per måned. `null` ved manglende beløp, ukjent eller 0 måneder. */
export function perMnd(belop: Ore | null, mnd: number | null): number | null {
  if (belop == null || mnd == null || mnd <= 0) return null;
  return belop / mnd;
}

export interface KategoriSum {
  kategori: Kategori;
  belop: Ore;
  antall: number;
  /** Andel av total driftskostnad, 0–1. 0 hvis total er 0. */
  andel: number;
}

/** Fordeling per kategori, sortert synkende på beløp. Kategorier uten oppføringer utelates. */
export function fordelingPerKategori(
  entries: ReadonlyArray<{ kategori: Kategori; belop: Ore }>,
): KategoriSum[] {
  const map = new Map<Kategori, { belop: number; antall: number }>();
  for (const e of entries) {
    const cur = map.get(e.kategori) ?? { belop: 0, antall: 0 };
    cur.belop += e.belop;
    cur.antall += 1;
    map.set(e.kategori, cur);
  }
  const total = sumBelop(entries);
  return [...map.entries()]
    .map(([kategori, v]) => ({ kategori, ...v, andel: total === 0 ? 0 : v.belop / total }))
    .sort((a, b) => b.belop - a.belop);
}

/** Sum av oppføringer i et gitt kalenderår. */
export function kostnadIAar(entries: ReadonlyArray<{ dato: string; belop: Ore }>, aar: number): Ore {
  const prefix = `${aar}-`;
  return sumBelop(entries.filter((e) => e.dato.startsWith(prefix)));
}

export interface BilInput {
  kjopsdato: string | null;
  kjopspris: Ore | null;
  omregistreringsavgift?: Ore | null;
  omregistreringFortSomUtgift?: boolean;
  startKm: number | null;
  startKmAnslag?: boolean;
  salgsdato: string | null;
  salgspris: Ore | null;
  sluttKm: number | null;
  sluttKmAnslag?: boolean;
}

export interface Bilokonomi {
  aktiv: boolean;
  /** true for aktiv bil: verditap og totaler bygger på estimat */
  erEstimat: boolean;
  /** null når kjøpsdato mangler */
  eierperiodeMnd: number | null;
  naaKm: number | null;
  kjortKm: number | null;
  /** true når kjørte km bygger på et anslått start- eller slutt-km */
  kjortKmAnslag: boolean;
  verditap: Ore | null;
  driftskostnad: Ore;
  totalkostnad: Ore | null;
  orePerKmTotalt: number | null;
  orePerKmDrift: number | null;
  orePerMndTotalt: number | null;
  orePerMndDrift: number | null;
  fordeling: KategoriSum[];
}

/** Samlet økonomioppsummering for én bil. */
export function bilokonomi(
  bil: BilInput,
  data: {
    entries: ReadonlyArray<{ kategori: Kategori; belop: Ore; dato: string }>;
    avlesninger: ReadonlyArray<{ km: number }>;
    verdivurderinger: ReadonlyArray<{ dato: string; estimertVerdi: Ore }>;
  },
  idag: string,
): Bilokonomi {
  const aktiv = bil.salgsdato == null;
  const mnd = bil.kjopsdato ? eierperiodeMnd(bil.kjopsdato, periodeSlutt(bil.salgsdato, idag)) : null;
  const naaKm = naavaerendeKm(data.avlesninger);
  // Solgt bil: slutt_km. Mangler den, faller vi tilbake på høyeste avlesning.
  const km = kjortKm(bil.startKm, aktiv ? naaKm : (bil.sluttKm ?? naaKm));
  const kmAnslag = km != null && (!!bil.startKmAnslag || (!aktiv && bil.sluttKm != null && !!bil.sluttKmAnslag));
  const tap = verditap({
    kjopspris: bil.kjopspris,
    salgsdato: bil.salgsdato,
    salgspris: bil.salgspris,
    sisteVerdivurdering: sisteVerdivurdering(data.verdivurderinger),
  });
  const drift = driftskostnad(data.entries);
  const total = totalkostnad(tap, drift, avgiftITillegg(bil));
  return {
    aktiv,
    erEstimat: aktiv,
    eierperiodeMnd: mnd,
    naaKm,
    kjortKm: km,
    kjortKmAnslag: kmAnslag,
    verditap: tap,
    driftskostnad: drift,
    totalkostnad: total,
    orePerKmTotalt: perKm(total, km),
    orePerKmDrift: perKm(drift, km),
    orePerMndTotalt: perMnd(total, mnd),
    orePerMndDrift: perMnd(drift, mnd),
    fordeling: fordelingPerKategori(data.entries),
  };
}
