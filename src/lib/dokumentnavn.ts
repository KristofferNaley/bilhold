import type { Dokumenttype } from "./kategorier";
import { DOKUMENTTYPE_NAVN, dato } from "./format";

/**
 * Navnet et dokument vises med: eget navn hvis satt, ellers «Type · regnr · dato» når både type og dato
 * er kjent, ellers filnavnet. Regnes ut ved visning, så det følger med hvis type eller dato rettes.
 */
export function dokumentNavn(d: {
  tittel: string | null;
  dokumenttype: string | null;
  dokumentDato: string | null;
  originalnavn: string;
  regnr: string;
}): string {
  if (d.tittel) return d.tittel;
  if (!d.dokumenttype || !d.dokumentDato) return d.originalnavn;
  const type = d.dokumenttype === "tilstandsrapport" ? "Tilstandsrapport" : DOKUMENTTYPE_NAVN[d.dokumenttype as Dokumenttype];
  return `${type} · ${d.regnr} · ${dato(d.dokumentDato)}`;
}
