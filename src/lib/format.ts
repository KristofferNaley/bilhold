/** Norske visningsformater. Beløp inn er alltid øre. */
import { REPARASJONSTYPE_NAVN, type DatoPresisjon, type Dokumenttype, type Kategori, type Reparasjonstype } from "./kategorier";

const heltall = new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 0 });
const toDesimaler = new Intl.NumberFormat("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const IKKE_BEREGNET = "ikke beregnet";

/** 1234567 øre → "12 346 kr". `null` → "ikke beregnet". */
export function kr(ore: number | null | undefined): string {
  if (ore == null) return IKKE_BEREGNET;
  return `${heltall.format(Math.round(ore / 100))} kr`;
}

/** Med øre: 123456 → "1 234,56 kr". */
export function krPresis(ore: number | null | undefined): string {
  if (ore == null) return IKKE_BEREGNET;
  return `${toDesimaler.format(ore / 100)} kr`;
}

/** Øre per km → "3,45 kr/km". */
export function krPerKm(orePerKm: number | null | undefined): string {
  if (orePerKm == null) return IKKE_BEREGNET;
  return `${toDesimaler.format(orePerKm / 100)} kr/km`;
}

/** 123456 → "123 456 km". */
export function km(v: number | null | undefined): string {
  if (v == null) return "–";
  return `${heltall.format(v)} km`;
}

/** "2024-03-07" → "07.03.2024". */
export function dato(iso: string | null | undefined): string {
  if (!iso) return "–";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

/** 27 → "2 år 3 mnd". null (ukjent kjøpsdato) → "–". */
export function periode(mnd: number | null): string {
  if (mnd == null) return "–";
  const aar = Math.floor(mnd / 12);
  const rest = mnd % 12;
  if (aar === 0) return `${rest} mnd`;
  if (rest === 0) return `${aar} år`;
  return `${aar} år ${rest} mnd`;
}

/**
 * Tolker brukerinntastet kronebeløp til øre. Godtar "12 345", "12345,50", "12.345,5", "1234.50", "kr 500".
 * Returnerer `null` for tom eller ugyldig input.
 */
export function parseKr(input: string): number | null {
  let s = input.replace(/kr|nok/gi, "").replace(/[\s  ]/g, "");
  if (s === "") return null;
  const komma = s.lastIndexOf(",");
  const punktum = s.lastIndexOf(".");
  if (komma >= 0 && punktum >= 0) {
    // Den siste er desimalskilletegn, den andre er tusenskille
    const dec = komma > punktum ? "," : ".";
    const tus = dec === "," ? "." : ",";
    s = s.split(tus).join("").replace(dec, ".");
  } else if (komma >= 0) {
    s = s.replace(",", ".");
  } else if (punktum >= 0 && /^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.split(".").join(""); // "12.345" = tusenskille
  }
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** "123 456" / "123456" → 123456. `null` for tom/ugyldig. */
export function parseKm(input: string): number | null {
  const s = input.replace(/km/gi, "").replace(/[\s  .]/g, "");
  if (!/^\d+$/.test(s)) return null;
  return Number(s);
}

/** Korte navn til knapper og smale lister. */
export const KATEGORI_KORT: Record<Kategori, string> = {
  service: "Service",
  reparasjon: "Reparasjon",
  dekk: "Dekk",
  eu_kontroll: "EU-kontroll",
  forsikring: "Forsikring",
  aarsavgift: "Trafikkforsikringsavgift",
  drivstoff: "Drivstoff",
  lading: "Lading",
  garasjeleie: "Garasjeleie",
  abonnement: "Abonnement",
  bompenger: "Bompenger",
  parkering: "Parkering",
  tilbehor: "Tilbehør",
  annet: "Annet",
};

/** Visningsnavn for påminnelsestyper. Ukjente typer vises som de er. */
export const PAAMINNELSE_NAVN: Record<string, string> = {
  service: "Service",
  eu_kontroll: "EU-kontroll",
  dekkskift: "Dekkskift",
  dekkrotasjon: "Dekkrotasjon",
  forsikring: "Forsikring",
  registerreim: "Registerreim",
  bremsevaeske: "Bremsevæske",
};
export const paaminnelseNavn = (t: string) => PAAMINNELSE_NAVN[t] ?? t.charAt(0).toUpperCase() + t.slice(1);

export const KATEGORI_NAVN: Record<Kategori, string> = {
  service: "Service",
  reparasjon: "Reparasjon",
  dekk: "Dekk",
  eu_kontroll: "EU-kontroll",
  forsikring: "Forsikring",
  aarsavgift: "Årsavgift / trafikkforsikringsavgift",
  drivstoff: "Drivstoff",
  lading: "Lading (elbil)",
  garasjeleie: "Garasjeleie",
  abonnement: "Abonnement",
  bompenger: "Bompenger",
  parkering: "Parkering",
  tilbehor: "Tilbehør",
  annet: "Annet",
};

/** Navnet på en oppføring i lister: «Bremser» når reparasjonen har type, ellers kategorien. */
export const oppforingNavn = (e: { kategori: Kategori; reparasjonstype?: Reparasjonstype | null }) =>
  e.kategori === "reparasjon" && e.reparasjonstype && e.reparasjonstype !== "annet" ? REPARASJONSTYPE_NAVN[e.reparasjonstype] : KATEGORI_KORT[e.kategori];

export const DOKUMENTTYPE_NAVN: Record<Dokumenttype, string> = {
  kjopekontrakt: "Kjøpekontrakt",
  salgskontrakt: "Salgskontrakt",
  vognkort: "Vognkort",
  kontrollseddel: "EU-kontroll",
  service: "Service",
  reparasjon: "Reparasjon",
  tilstandsrapport: "Tilstandsrapport / NAF-test",
  servicehefte: "Servicehefte",
  faktura: "Faktura",
  kvittering: "Kvittering",
  forsikring: "Forsikring",
  annet: "Annet",
};

export const MND_KORT = ["jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des"];
export const MND_LANG = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"];

/** Dato vist etter presisjon: "07.03.2024", "mars 2024", "2024", "i eierperioden". */
export function datoMedPresisjon(iso: string, p: DatoPresisjon): string {
  if (p === "maaned") return `${MND_LANG[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
  if (p === "aar") return iso.slice(0, 4);
  if (p === "eierperiode") return "i eierperioden";
  return dato(iso);
}

/** 19184 → "19 184" (uten enhet). */
export const fmtKm = (v: number): string => heltall.format(v);

/** Kort dato til lister og tekst: "07.03.2024". */
export const datoKort = dato;
