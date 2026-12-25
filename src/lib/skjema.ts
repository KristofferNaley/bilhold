/** Hjelpere for å lese og validere FormData i server actions. */
import { parseKm, parseKr } from "./format";

export class Valideringsfeil extends Error {}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function tekst(f: FormData, navn: string): string | null {
  const v = f.get(navn);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t === "" ? null : t;
}

export function paakrevdTekst(f: FormData, navn: string, label: string): string {
  const t = tekst(f, navn);
  if (!t) throw new Valideringsfeil(`${label} må fylles ut.`);
  return t;
}

export function dato(f: FormData, navn: string, label: string): string | null {
  const t = tekst(f, navn);
  if (t == null) return null;
  if (!ISO.test(t) || Number.isNaN(Date.parse(t))) throw new Valideringsfeil(`${label} er ikke en gyldig dato.`);
  return t;
}

export function paakrevdDato(f: FormData, navn: string, label: string): string {
  const d = dato(f, navn, label);
  if (!d) throw new Valideringsfeil(`${label} må fylles ut.`);
  return d;
}

/** Kronebeløp fra skjema til øre. */
export function belop(f: FormData, navn: string, label: string): number | null {
  const t = tekst(f, navn);
  if (t == null) return null;
  const ore = parseKr(t);
  if (ore == null) throw new Valideringsfeil(`${label}: «${t}» er ikke et gyldig beløp.`);
  if (ore < 0) throw new Valideringsfeil(`${label} kan ikke være negativt.`);
  if (ore > 2_000_000_000) throw new Valideringsfeil(`${label} er urimelig høyt.`);
  return ore;
}

export function paakrevdBelop(f: FormData, navn: string, label: string): number {
  const b = belop(f, navn, label);
  if (b == null) throw new Valideringsfeil(`${label} må fylles ut.`);
  return b;
}

export function kmVerdi(f: FormData, navn: string, label: string): number | null {
  const t = tekst(f, navn);
  if (t == null) return null;
  const k = parseKm(t);
  if (k == null || k > 3_000_000) throw new Valideringsfeil(`${label}: «${t}» er ikke en gyldig km-stand.`);
  return k;
}

export function heltall(f: FormData, navn: string, label: string, min: number, max: number): number | null {
  const t = tekst(f, navn);
  if (t == null) return null;
  const n = Number(t.replace(/\s/g, ""));
  if (!Number.isInteger(n) || n < min || n > max) throw new Valideringsfeil(`${label} må være et heltall mellom ${min} og ${max}.`);
  return n;
}

export function id(f: FormData | string | undefined | null, navn = "id"): number | null {
  const v = typeof f === "string" || f == null ? f : f.get(navn);
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Øre til tekst for et input-felt: 38900000 → "389000", 123450 → "1234,50". */
export function oreTilInput(ore: number | null | undefined): string {
  if (ore == null) return "";
  return ore % 100 === 0 ? String(ore / 100) : (ore / 100).toFixed(2).replace(".", ",");
}

/** Kjører en action-kropp og gjør Valideringsfeil om til en melding. */
export async function medValidering<T>(fn: () => Promise<T>): Promise<T | { feil: string }> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Valideringsfeil) return { feil: e.message };
    throw e;
  }
}
