import type { Attachment, Entry, Forsikringsavtale } from "@/db/schema";
import { KATEGORI_KORT, dato } from "./format";
import { dokumentNavn } from "./dokumentnavn";

export interface DokumentRad {
  id: number;
  vehicleId: number;
  regnr: string;
  /** Visningsnavnet (eget navn, automatisk navn eller filnavn) */
  navn: string;
  tittel: string | null;
  originalnavn: string;
  filtype: "pdf" | "bilde";
  dokumenttype: string | null;
  dokumentDato: string | null;
  km: number | null;
  leverandor: string | null;
  /** Når filen ble lastet opp, ferdig formatert */
  datoTekst: string;
  /** Sorteringsnøkkel: dokumentdato, ellers opplastingsdato */
  sortering: string;
  storrelse: number;
  /** Utgiften dokumentet hører til. Beløp i øre */
  kobling: { tekst: string; href: string; kategori: string; belop: number } | null;
  /** Forsikringsavtalen dokumentet hører til */
  avtale: { tekst: string; href: string } | null;
  forslag: { dato: string; km: number | null; leverandor: string | null } | null;
  bil: { navn: string; href: string } | null;
  kanRedigere: boolean;
}

export function tilDokumentRad(
  a: Attachment,
  o: { regnr: string; entry?: Entry; avtale?: Forsikringsavtale; bil: DokumentRad["bil"]; kanRedigere: boolean },
): DokumentRad {
  const lastetOpp = a.opprettet.toISOString().slice(0, 10);
  const e = o.entry;
  return {
    id: a.id,
    vehicleId: a.vehicleId,
    regnr: o.regnr,
    navn: dokumentNavn({ ...a, regnr: o.regnr }),
    tittel: a.tittel,
    originalnavn: a.originalnavn,
    filtype: a.type,
    dokumenttype: a.dokumenttype,
    dokumentDato: a.dokumentDato,
    km: a.km,
    leverandor: a.leverandor,
    datoTekst: dato(lastetOpp),
    sortering: a.dokumentDato ?? lastetOpp,
    storrelse: a.storrelse,
    kobling: e ? { tekst: `${KATEGORI_KORT[e.kategori]} ${dato(e.dato)}`, href: `/oppforing/${e.id}/rediger`, kategori: KATEGORI_KORT[e.kategori], belop: e.belop } : null,
    avtale: o.avtale
      ? { tekst: `${o.avtale.selskap ?? "Forsikring"}${o.avtale.fraDato ? ` fra ${dato(o.avtale.fraDato)}` : ""}`, href: `/biler/${a.vehicleId}?fane=forsikring${o.kanRedigere ? `&avtale=${o.avtale.id}` : ""}` }
      : null,
    forslag: e && e.datoPresisjon === "dag" ? { dato: e.dato, km: e.km, leverandor: e.verksted } : null,
    bil: o.bil,
    kanRedigere: o.kanRedigere,
  };
}

export const sorterDokumenter = (rader: DokumentRad[]) => rader.sort((a, b) => b.sortering.localeCompare(a.sortering) || b.id - a.id);
