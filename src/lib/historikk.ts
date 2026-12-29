import { KATEGORI_GRUPPE, type Dokumenttype, type Kategori } from "./kategorier";

/** Hovedgrupper i historikken, i den rekkefølgen en kjøper vil lete etter dem. */
export const HISTORIKK_GRUPPER: { navn: string; kategorier: Kategori[]; dokumenttyper: Dokumenttype[] }[] = [
  { navn: "Service", kategorier: ["service"], dokumenttyper: ["service", "servicehefte"] },
  { navn: "EU-kontroll", kategorier: ["eu_kontroll"], dokumenttyper: ["kontrollseddel"] },
  { navn: "Reparasjoner", kategorier: ["reparasjon"], dokumenttyper: ["reparasjon"] },
  { navn: "Dekk", kategorier: ["dekk"], dokumenttyper: [] },
  { navn: "Tilbehør og annet", kategorier: ["tilbehor", "annet"], dokumenttyper: [] },
];

/** Private avtaler som ikke hører hjemme i en historikk man gir til andre. */
const PRIVATE: Dokumenttype[] = ["kjopekontrakt", "salgskontrakt", "forsikring"];

/** Gruppene der kvitteringen dokumenterer vedlikeholdet, og derfor følger med i PDF-en uten at brukeren velger det. */
const VIKTIGE_GRUPPER = ["Service", "EU-kontroll", "Reparasjoner"];

/** Skal vedlegget være huket av fra start? `gruppe` er null for dokumenter uten egen gruppe. */
export function vedleggSomStandard(gruppe: string | null, type: Dokumenttype | null): boolean {
  if (type && PRIVATE.includes(type)) return false; // kan være koblet til en utgift, men inneholder navn og adresse
  return type === "tilstandsrapport" || (gruppe != null && VIKTIGE_GRUPPER.includes(gruppe));
}

interface Oppforing {
  id: number;
  kategori: Kategori;
  dato: string;
  km: number | null;
}
interface Dokument {
  id: number;
  entryId: number | null;
  dokumenttype: Dokumenttype | null;
  dokumentDato: string | null;
  km: number | null;
}

export type HistorikkRad<E, D> = { entry: E; dokumenter: D[] } | { entry: null; dokumenter: [D] };

/**
 * Fletter utgifter og dokumenter. Et dokument teller som vedlegg på utgiften det er koblet til, eller på en utgift
 * i samme gruppe på samme dato. Ellers får service-, EU- og reparasjonsdokumenter egen rad, og resten listes
 * som øvrig dokumentasjon. Kontrakter, forsikring, bilbilder og kvitteringer for løpende kostnader utelates.
 */
export function byggHistorikk<E extends Oppforing, D extends Dokument>(entries: E[], dokumenter: D[]) {
  const hendelser = entries.filter((e) => KATEGORI_GRUPPE[e.kategori] === "hendelse");
  const vedlegg = new Map<number, D[]>(hendelser.map((e) => [e.id, []]));
  const loepende = new Set(entries.filter((e) => KATEGORI_GRUPPE[e.kategori] !== "hendelse").map((e) => e.id));
  const egne = new Map<string, D[]>();
  const ovrige: D[] = [];
  for (const d of dokumenter) {
    if (d.entryId != null && vedlegg.has(d.entryId)) {
      vedlegg.get(d.entryId)!.push(d);
      continue;
    }
    const type = d.dokumenttype;
    if (!type || PRIVATE.includes(type)) continue;
    const gruppe = HISTORIKK_GRUPPER.find((g) => g.dokumenttyper.includes(type));
    if (!gruppe) {
      if (d.entryId == null || !loepende.has(d.entryId)) ovrige.push(d);
      continue;
    }
    const samme = d.dokumentDato ? hendelser.find((e) => e.dato === d.dokumentDato && gruppe.kategorier.includes(e.kategori)) : undefined;
    if (samme) vedlegg.get(samme.id)!.push(d);
    else egne.set(gruppe.navn, [...(egne.get(gruppe.navn) ?? []), d]);
  }
  const datoFor = (r: HistorikkRad<E, D>) => (r.entry ? r.entry.dato : (r.dokumenter[0].dokumentDato ?? ""));
  const grupper = HISTORIKK_GRUPPER.map((g) => ({
    ...g,
    rader: [
      ...hendelser.filter((e) => g.kategorier.includes(e.kategori)).map((e): HistorikkRad<E, D> => ({ entry: e, dokumenter: vedlegg.get(e.id)! })),
      ...(egne.get(g.navn) ?? []).map((d): HistorikkRad<E, D> => ({ entry: null, dokumenter: [d] })),
    ].sort((a, b) => datoFor(b).localeCompare(datoFor(a))), // nyeste først, udaterte sist
  })).filter((g) => g.rader.length > 0);
  ovrige.sort((a, b) => (b.dokumentDato ?? "").localeCompare(a.dokumentDato ?? ""));
  return { grupper, ovrige };
}
