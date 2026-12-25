/** Datoer håndteres som ISO-strenger (ÅÅÅÅ-MM-DD) for å unngå tidssonefeil. */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIso(d: string): { y: number; m: number; d: number } {
  const m = ISO.exec(d);
  if (!m) throw new Error(`Ugyldig dato: ${d}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

/** Dagens dato i norsk tid som ÅÅÅÅ-MM-DD. */
export function iDag(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Oslo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function toUtc(d: string): number {
  const { y, m, d: day } = parseIso(d);
  return Date.UTC(y, m - 1, day);
}

/** Antall dager fra `fra` til `til` (negativt hvis `til` er før `fra`). */
export function dagerMellom(fra: string, til: string): number {
  return Math.round((toUtc(til) - toUtc(fra)) / 86_400_000);
}

/** Legger til hele måneder. Dag klemmes til siste dag i måneden (31.01 + 1 mnd = 28./29.02). */
export function leggTilMnd(d: string, mnd: number): string {
  const { y, m, d: day } = parseIso(d);
  const total = y * 12 + (m - 1) + mnd;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const sisteDag = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const nd = Math.min(day, sisteDag);
  return `${ny}-${String(nm).padStart(2, "0")}-${String(nd).padStart(2, "0")}`;
}

/** Legger til dager (kan være negativt). */
export function leggTilDager(d: string, dager: number): string {
  const { y, m, d: day } = parseIso(d);
  return new Date(Date.UTC(y, m - 1, day + dager)).toISOString().slice(0, 10);
}

/** Siste dag i måneden før `d`. */
export function sisteDagForrigeMaaned(d: string): string {
  const { y, m } = parseIso(d);
  return new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
}
