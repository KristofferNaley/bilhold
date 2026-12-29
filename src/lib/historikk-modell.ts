/** Innholdet i historikken for én bil, felles for siden og PDF-en. Bare rene data, så klientkomponenter kan bruke det. */
import type { Attachment, Entry, OdometerReading, Vehicle } from "@/db/schema";
import { DOKUMENTTYPE_NAVN, KATEGORI_NAVN, dato, datoMedPresisjon, km } from "./format";
import { byggHistorikk, vedleggSomStandard } from "./historikk";
import type { Kategori } from "./kategorier";

export interface HistorikkDokument {
  id: number;
  navn: string;
  filtype: "pdf" | "bilde";
  /** Er med i PDF-en hvis brukeren ikke velger noe annet */
  standard: boolean;
  /** Overskrift på vedleggssiden: hva det gjelder, når og hvor */
  gjelder: string;
}
export interface HistorikkLinje {
  id: string;
  dato: string;
  km: string | null;
  /** Bare i grupper med flere kategorier */
  kategori: string | null;
  hva: string | null;
  hvor: string | null;
  /** Øre. null for dokumenter uten utgift */
  belop: number | null;
  dokumenter: HistorikkDokument[];
}
export interface HistorikkModell {
  bilId: number;
  regnr: string;
  bilnavn: string;
  utarbeidet: string;
  info: [string, string][];
  grupper: { navn: string; farge: Kategori; linjer: HistorikkLinje[] }[];
  kmTekst: string | null;
}

interface Grunnlag {
  bil: Vehicle;
  entries: Entry[];
  vedlegg: Attachment[];
  avlesninger: Pick<OdometerReading, "dato" | "km">[];
  naaKm: number | null;
}

const ANNEN = "Annen dokumentasjon";
const sammen = (...deler: (string | null | undefined)[]) => deler.filter(Boolean).join(" · ");

export function historikkModell({ bil, entries, vedlegg, avlesninger, naaKm }: Grunnlag, idag: string): HistorikkModell {
  const { grupper, ovrige } = byggHistorikk(entries, vedlegg);
  const dokNavn = (x: Attachment) => x.tittel ?? (x.dokumenttype ? DOKUMENTTYPE_NAVN[x.dokumenttype] : x.originalnavn);
  const tilDokument = (x: Attachment, gruppe: string | null, gjelder: (string | null)[]): HistorikkDokument => ({
    id: x.id,
    navn: dokNavn(x),
    filtype: x.type,
    standard: vedleggSomStandard(gruppe, x.dokumenttype),
    gjelder: sammen(...gjelder.filter((g) => g !== dokNavn(x))),
  });
  const avl = [...avlesninger].sort((a, b) => a.dato.localeCompare(b.dato) || a.km - b.km);
  const info: [string, string | null][] = [
    ["Registreringsnummer", bil.regnr],
    ["Understellsnummer (VIN)", bil.vin],
    ["Merke og modell", `${bil.merke} ${bil.modell}`],
    ["Årsmodell", bil.aarsmodell ? String(bil.aarsmodell) : null],
    ["Drivstoff", bil.drivstofftype],
    ["Km-stand nå", naaKm != null ? km(naaKm) : null],
    ["Neste EU-kontroll", bil.euFrist ? dato(bil.euFrist) : null],
    ["Kjøpt", bil.kjopsdato ? sammen(dato(bil.kjopsdato), bil.startKm != null ? km(bil.startKm) : null) : null],
    ["Solgt/avsluttet", bil.salgsdato ? `${sammen(dato(bil.salgsdato), bil.sluttKm != null ? km(bil.sluttKm) : null)} (${bil.avslutning === "vraket" ? "vraket" : "solgt"})` : null],
    ["Serviceavtale", bil.serviceavtale],
    ["Tidligere skader", bil.tidligereSkader],
  ];
  const ut: HistorikkModell["grupper"] = grupper.map((g) => ({
    navn: g.navn,
    farge: g.kategorier[0]!,
    linjer: g.rader.map((r): HistorikkLinje => {
      const e = r.entry;
      const forste = r.dokumenter[0];
      const naar = e ? datoMedPresisjon(e.dato, e.datoPresisjon) : forste?.dokumentDato ? dato(forste.dokumentDato) : null;
      const kmStand = e?.km ?? r.dokumenter.find((x) => x.km != null)?.km ?? null;
      const hvor = e?.verksted ?? r.dokumenter.find((x) => x.leverandor)?.leverandor ?? null;
      const gjelder = [e ? KATEGORI_NAVN[e.kategori] : g.navn, naar, hvor];
      return {
        id: e ? `e${e.id}` : `d${forste!.id}`,
        dato: naar ?? "–",
        km: kmStand != null ? km(kmStand) : null,
        kategori: e && g.kategorier.length > 1 ? KATEGORI_NAVN[e.kategori] : null,
        hva: e ? e.notat : dokNavn(forste!),
        hvor,
        belop: e ? e.belop : null,
        dokumenter: r.dokumenter.map((x) => tilDokument(x, g.navn, gjelder)),
      };
    }),
  }));
  if (ovrige.length > 0) {
    ut.push({
      navn: ANNEN,
      farge: "annet",
      linjer: ovrige.map((x) => {
        const naar = x.dokumentDato ? dato(x.dokumentDato) : null;
        return {
          id: `d${x.id}`,
          dato: naar ?? "–",
          km: x.km != null ? km(x.km) : null,
          kategori: null,
          hva: dokNavn(x),
          hvor: x.leverandor,
          belop: null,
          dokumenter: [tilDokument(x, null, [naar, x.leverandor])],
        };
      }),
    });
  }
  return {
    bilId: bil.id,
    regnr: bil.regnr,
    bilnavn: `${bil.merke} ${bil.modell}`,
    utarbeidet: dato(idag),
    info: info.filter((r): r is [string, string] => !!r[1]),
    grupper: ut,
    kmTekst: avl.length > 0 ? `${avl.length} ${avl.length === 1 ? "avlesning" : "avlesninger"} fra ${dato(avl[0]!.dato)} (${km(avl[0]!.km)}) til ${dato(avl.at(-1)!.dato)} (${km(avl.at(-1)!.km)}).` : null,
  };
}

export const alleDokumenter = (m: Pick<HistorikkModell, "grupper">) => m.grupper.flatMap((g) => g.linjer.flatMap((l) => l.dokumenter));

/** «Bilhold historikk - AB12345 - 2026-01-31.pdf». Datoen står som ÅÅÅÅ-MM-DD, så filene sorteres riktig. */
export const historikkFilnavn = (regnr: string, idag: string) => `Bilhold historikk - ${regnr.replace(/[\\/:*?"<>|\s]+/g, "")} - ${idag}.pdf`;
