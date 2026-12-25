/**
 * Kolonner i «Sammenlign biler». Mangler grunnlaget, er verdien null og `mangler` sier hva som må legges inn.
 * Aldri 0 i stedet for manglende data. Beløp i øre.
 */
import type { Kategori } from "../kategorier";
import type { Bilokonomi } from "./index";
import type { KmEstimat } from "./kmPerAar";

export type Mangel = "kjopspris" | "kjopsdato" | "verdivurdering" | "salgspris" | "km" | "kandidat";

export interface Celle {
  verdi: number | null;
  mangler?: Mangel;
}
export interface Kolonne {
  type: "bil" | "kandidat";
  id: number;
  navn: string;
  kjopspris: Celle;
  kmPerAar: Celle;
  driftPerMnd: Celle;
  krPerKmDrift: Celle;
  verditapPerAar: Celle;
  krPerKmTotalt: Celle;
  storsteKategori: Kategori | null;
}

const celle = (verdi: number | null | undefined, mangler: Mangel): Celle => (verdi == null ? { verdi: null, mangler } : { verdi });

export function bilKolonne(i: {
  id: number;
  navn: string;
  kjopspris: number | null;
  kjopsdato: string | null;
  okonomi: Bilokonomi;
  kmEstimat: KmEstimat | null;
}): Kolonne {
  const o = i.okonomi;
  const verdiMangel: Mangel = o.aktiv ? "verdivurdering" : "salgspris";
  const verditapAar = o.verditap != null && o.eierperiodeMnd ? Math.round(o.verditap / (o.eierperiodeMnd / 12)) : null;
  const drift = o.eierperiodeMnd ? "ok" : "mangler";
  return {
    type: "bil",
    id: i.id,
    navn: i.navn,
    kjopspris: celle(i.kjopspris, "kjopspris"),
    kmPerAar: celle(i.kmEstimat?.kmPerAar, "km"),
    driftPerMnd: celle(drift === "ok" ? o.orePerMndDrift : null, "kjopsdato"),
    krPerKmDrift: celle(o.orePerKmDrift, "km"),
    verditapPerAar: celle(verditapAar, o.eierperiodeMnd ? verdiMangel : "kjopsdato"),
    krPerKmTotalt: celle(o.orePerKmTotalt, o.verditap == null ? verdiMangel : "km"),
    storsteKategori: o.fordeling[0]?.kategori ?? null,
  };
}

export interface KandidatInput {
  id: number;
  navn: string;
  pris: number;
  forsikringPerAar: number | null;
  verditapPerAar: number | null;
  forbruk: number | null;
  forbrukEnhet: "kwh_per_100km" | "l_per_mil" | null;
  /** Øre per kWh eller liter */
  energipris: number | null;
}

/** Faktisk bruk de siste 12 månedene (fra brukerens egen bil), til kandidatkolonnen. */
export interface FaktiskBruk {
  kmPerAar: number | null;
  bomPerAar: number;
  parkeringPerAar: number;
  /** Eget snitt øre/kWh fra lading, brukt når kandidaten er elbil uten oppgitt energipris */
  egenOrePerKwh: number | null;
}

/** Energikostnad per år i øre, eller null hvis forbruk, pris eller km mangler. */
export function energiPerAar(k: KandidatInput, bruk: FaktiskBruk): number | null {
  if (k.forbruk == null || k.forbrukEnhet == null || bruk.kmPerAar == null) return null;
  if (k.forbrukEnhet === "kwh_per_100km") {
    const pris = k.energipris ?? bruk.egenOrePerKwh;
    return pris == null ? null : Math.round((k.forbruk * bruk.kmPerAar * pris) / 100);
  }
  // l/mil: 1 mil = 10 km
  return k.energipris == null ? null : Math.round(k.forbruk * (bruk.kmPerAar / 10) * k.energipris);
}

export function kandidatKolonne(k: KandidatInput, bruk: FaktiskBruk): Kolonne {
  const energi = energiPerAar(k, bruk);
  const km = bruk.kmPerAar;
  const driftAar = k.forsikringPerAar != null && energi != null ? k.forsikringPerAar + energi + bruk.bomPerAar + bruk.parkeringPerAar : null;
  const totalt = driftAar != null && k.verditapPerAar != null ? driftAar + k.verditapPerAar : null;
  return {
    type: "kandidat",
    id: k.id,
    navn: k.navn,
    kjopspris: { verdi: k.pris },
    kmPerAar: celle(km, "km"),
    driftPerMnd: celle(driftAar != null ? Math.round(driftAar / 12) : null, "kandidat"),
    krPerKmDrift: celle(driftAar != null && km ? Math.round(driftAar / km) : null, km ? "kandidat" : "km"),
    verditapPerAar: celle(k.verditapPerAar, "kandidat"),
    krPerKmTotalt: celle(totalt != null && km ? Math.round(totalt / km) : null, km ? "kandidat" : "km"),
    storsteKategori: null,
  };
}
