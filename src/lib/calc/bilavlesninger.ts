/**
 * Km ved kjøp og salg som avlesninger. De leses fra bilen og lagres aldri som egne avlesninger,
 * så tallet finnes bare ett sted. Rene funksjoner.
 */
export type LagretKilde = "manuell" | "oppforing" | "dokument";
export type BilKilde = "kjop" | "salg" | "vraking";

export interface KmBil {
  kjopsdato: string | null;
  startKm: number | null;
  startKmAnslag: boolean;
  salgsdato: string | null;
  sluttKm: number | null;
  sluttKmAnslag: boolean;
  avslutning: "solgt" | "vraket" | null;
}

interface Lagret {
  dato: string;
  km: number;
  kilde: LagretKilde;
}

export interface FraBil {
  id: null;
  dato: string;
  km: number;
  kilde: BilKilde;
  /** Anslåtte km vises i listen, men brukes ikke i beregninger */
  anslag: boolean;
}

export function bilavlesninger(bil: KmBil): FraBil[] {
  const res: FraBil[] = [];
  if (bil.kjopsdato && bil.startKm != null) res.push({ id: null, dato: bil.kjopsdato, km: bil.startKm, kilde: "kjop", anslag: bil.startKmAnslag });
  if (bil.salgsdato && bil.sluttKm != null) {
    res.push({ id: null, dato: bil.salgsdato, km: bil.sluttKm, kilde: bil.avslutning === "vraket" ? "vraking" : "salg", anslag: bil.sluttKmAnslag });
  }
  return res;
}

/**
 * Lagrede avlesninger sammen med km ved kjøp og salg, nyeste først.
 * En lagret avlesning med samme dato og km som kjøpet eller salget er samme måling, og vises bare én gang.
 */
export function medBilavlesninger<T extends Lagret>(bil: KmBil, lagrede: ReadonlyArray<T>): ((T & { anslag: false }) | FraBil)[] {
  const samme = (a: { dato: string; km: number }, b: { dato: string; km: number }) => a.dato === b.dato && a.km === b.km;
  const fraBil = bilavlesninger(bil).map((b) =>
    // En faktura eller et dokument med samme tall bekrefter anslaget
    b.anslag && lagrede.some((l) => l.kilde !== "manuell" && samme(l, b)) ? { ...b, anslag: false } : b,
  );
  const egne = lagrede.filter((l) => !fraBil.some((b) => samme(l, b))).map((l) => ({ ...l, anslag: false as const }));
  return [...egne, ...fraBil].sort((a, b) => (a.dato === b.dato ? b.km - a.km : a.dato < b.dato ? 1 : -1));
}

/** Bare målte tall, til beregningene. */
export const sikreAvlesninger = <T extends { anslag: boolean }>(avl: ReadonlyArray<T>): T[] => avl.filter((a) => !a.anslag);
