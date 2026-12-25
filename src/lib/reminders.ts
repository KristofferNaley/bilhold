/**
 * Forfallslogikk for påminnelser. Rene funksjoner; "i dag" sendes inn.
 *
 * - Km-basert: "snart" når gjenstående km ≤ maks(10 % av intervallet, 1 000 km).
 * - Dato-basert: "snart" når det er ≤ 30 dager igjen.
 * - EU-kontroll: fristen hentes fra SVV (vehicle.eu_frist), ikke fra intervall.
 * - Har påminnelsen både km og måneder, gjelder det som kommer først (verste status).
 */
import { dagerMellom, leggTilMnd } from "./dato";

export const DAGER_VARSEL = 30;
export const KM_VARSEL_MIN = 1000;
export const KM_VARSEL_ANDEL = 0.1;

export type Status = "forfalt" | "snart" | "ok" | "ukjent";

export interface PaaminnelseInput {
  type: string;
  intervallKm: number | null;
  intervallMnd: number | null;
  sistUtfortDato: string | null;
  sistUtfortKm: number | null;
  aktiv: boolean;
}

export interface Forfall {
  status: Status;
  nesteKm: number | null;
  gjenstaarKm: number | null;
  nesteDato: string | null;
  gjenstaarDager: number | null;
}

const RANG: Record<Status, number> = { forfalt: 3, snart: 2, ok: 1, ukjent: 0 };
const verst = (a: Status, b: Status): Status => (RANG[a] >= RANG[b] ? a : b);

export function kmTerskel(intervallKm: number): number {
  return Math.max(intervallKm * KM_VARSEL_ANDEL, KM_VARSEL_MIN);
}

export function kmStatus(gjenstaar: number, intervallKm: number): Status {
  if (gjenstaar < 0) return "forfalt";
  return gjenstaar <= kmTerskel(intervallKm) ? "snart" : "ok";
}

export function datoStatus(gjenstaarDager: number): Status {
  if (gjenstaarDager < 0) return "forfalt";
  return gjenstaarDager <= DAGER_VARSEL ? "snart" : "ok";
}

export function erEuKontroll(type: string): boolean {
  return type === "eu_kontroll";
}

export function beregnForfall(
  p: PaaminnelseInput,
  ctx: { naaKm: number | null; euFrist: string | null; idag: string },
): Forfall {
  let status: Status = "ukjent";
  let nesteKm: number | null = null;
  let gjenstaarKm: number | null = null;
  let nesteDato: string | null = null;
  let gjenstaarDager: number | null = null;

  if (p.intervallKm && p.intervallKm > 0 && p.sistUtfortKm != null) {
    nesteKm = p.sistUtfortKm + p.intervallKm;
    if (ctx.naaKm != null) {
      gjenstaarKm = nesteKm - ctx.naaKm;
      status = verst(status, kmStatus(gjenstaarKm, p.intervallKm));
    }
  }

  if (erEuKontroll(p.type) && ctx.euFrist) {
    nesteDato = ctx.euFrist;
  } else if (p.intervallMnd && p.intervallMnd > 0 && p.sistUtfortDato) {
    nesteDato = leggTilMnd(p.sistUtfortDato, p.intervallMnd);
  }
  if (nesteDato) {
    gjenstaarDager = dagerMellom(ctx.idag, nesteDato);
    status = verst(status, datoStatus(gjenstaarDager));
  }

  return { status, nesteKm, gjenstaarKm, nesteDato, gjenstaarDager };
}

export interface PaaminnelseMedForfall<T> {
  paaminnelse: T | null; // null = utledet fra SVV-frist uten egen rad
  type: string;
  forfall: Forfall;
}

/**
 * Forfall for alle aktive påminnelser på en bil. Har bilen en EU-frist men ingen
 * eu_kontroll-påminnelse, legges en utledet påminnelse til automatisk.
 * Sortert: forfalt → snart → ok → ukjent, deretter nærmeste dato.
 */
export function forfallForBil<T extends PaaminnelseInput>(
  paaminnelser: ReadonlyArray<T>,
  ctx: { naaKm: number | null; euFrist: string | null; idag: string },
): PaaminnelseMedForfall<T>[] {
  const res: PaaminnelseMedForfall<T>[] = paaminnelser
    .filter((p) => p.aktiv)
    .map((p) => ({ paaminnelse: p, type: p.type, forfall: beregnForfall(p, ctx) }));

  if (ctx.euFrist && !paaminnelser.some((p) => p.aktiv && erEuKontroll(p.type))) {
    const gjenstaarDager = dagerMellom(ctx.idag, ctx.euFrist);
    res.push({
      paaminnelse: null,
      type: "eu_kontroll",
      forfall: {
        status: datoStatus(gjenstaarDager),
        nesteKm: null,
        gjenstaarKm: null,
        nesteDato: ctx.euFrist,
        gjenstaarDager,
      },
    });
  }

  return res.sort(
    (a, b) =>
      RANG[b.forfall.status] - RANG[a.forfall.status] ||
      (a.forfall.gjenstaarDager ?? Infinity) - (b.forfall.gjenstaarDager ?? Infinity),
  );
}

/** Påminnelser som skal vises på forsiden (forfalt eller snart). */
export function maaVarsles(f: Forfall): boolean {
  return f.status === "forfalt" || f.status === "snart";
}
