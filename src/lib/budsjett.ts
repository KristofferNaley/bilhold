/** Budsjettbruk og varselnivå (80 % / 100 %). Rene funksjoner; beløp i øre. */
export type BudsjettNivaa = "ok" | "naer" | "over";

export const BUDSJETT_VARSEL_ANDEL = 0.8;

export interface BudsjettBruk {
  brukt: number;
  budsjett: number;
  andel: number;
  nivaa: BudsjettNivaa;
}

/** `null` når budsjettet er 0 eller mangler. 100 % er «over» (grensen er nådd). */
export function budsjettBruk(brukt: number, budsjett: number | null | undefined): BudsjettBruk | null {
  if (!budsjett || budsjett <= 0) return null;
  const andel = brukt / budsjett;
  return { brukt, budsjett, andel, nivaa: andel >= 1 ? "over" : andel >= BUDSJETT_VARSEL_ANDEL ? "naer" : "ok" };
}
