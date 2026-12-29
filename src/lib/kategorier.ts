/** Kategorier for oppføringer. Egen fil slik at klientkomponenter kan importere uten Drizzle. */
export const KATEGORIER = [
  "service",
  "reparasjon",
  "dekk",
  "eu_kontroll",
  "forsikring",
  "aarsavgift",
  "drivstoff",
  "lading",
  "bompenger",
  "parkering",
  "garasjeleie",
  "abonnement",
  "tilbehor",
  "annet",
] as const;
export type Kategori = (typeof KATEGORIER)[number];

/** Bompenger og parkering er to ulike utgifter og skal aldri slås sammen i summer, filtre eller grafer. */
export const GAMLE_KATEGORIER: Record<string, string> = {
  parkering_bompenger: "Kategorien «parkering_bompenger» er delt i to. Bruk «bompenger» eller «parkering».",
};

/** Hendelser er enkeltstående (verksted, dekk, kontroll). Løpende er utgifter som kommer jevnlig. */
export const KOSTNADSGRUPPER = ["hendelse", "lopende"] as const;
export type Kostnadsgruppe = (typeof KOSTNADSGRUPPER)[number];

export const KATEGORI_GRUPPE: Record<Kategori, Kostnadsgruppe> = {
  service: "hendelse",
  reparasjon: "hendelse",
  dekk: "hendelse",
  eu_kontroll: "hendelse",
  tilbehor: "hendelse",
  annet: "hendelse",
  bompenger: "lopende",
  parkering: "lopende",
  forsikring: "lopende",
  aarsavgift: "lopende",
  drivstoff: "lopende",
  lading: "lopende",
  garasjeleie: "lopende",
  abonnement: "lopende",
};

/** Hvor sikker datoen på en oppføring er. `dato` lagres alltid (for sortering); presisjonen styrer visning og statistikk. */
export const DATO_PRESISJONER = ["dag", "maaned", "aar", "eierperiode"] as const;
export type DatoPresisjon = (typeof DATO_PRESISJONER)[number];

/** Dokumenttyper for vedlegg. */
export const DOKUMENTTYPER = [
  "kjopekontrakt",
  "salgskontrakt",
  "vognkort",
  "kontrollseddel",
  "service",
  "reparasjon",
  "tilstandsrapport",
  "servicehefte",
  "faktura",
  "kvittering",
  "forsikring",
  "annet",
] as const;
export type Dokumenttype = (typeof DOKUMENTTYPER)[number];

/** Forslag til kildefelt på oppføringer. Fritekst er også lov. */
export const KILDE_FORSLAG = ["faktura", "kvittering", "regneark", "kontrollseddel", "kontrakt", "bankutskrift", "anslag"] as const;

/** Hvordan eierskapet endte. Sluttdato ligger i vehicle.salgsdato for begge. */
export const AVSLUTNINGER = ["solgt", "vraket"] as const;
export type Avslutning = (typeof AVSLUTNINGER)[number];

/** Hvor bilen ble ladet. */
export const LADESTEDER = ["hjemme", "jobb", "offentlig"] as const;
export type Ladested = (typeof LADESTEDER)[number];
export const LADESTED_NAVN: Record<Ladested, string> = { hjemme: "Hjemme", jobb: "Jobb", offentlig: "Offentlig" };

/** Hva en reparasjon gjaldt. Valgfritt felt under kategorien «reparasjon», ikke en egen kategori i summer og grafer. */
export const REPARASJONSTYPER = ["bremser", "batteri_12v", "elektronikk", "karosseri", "annet"] as const;
export type Reparasjonstype = (typeof REPARASJONSTYPER)[number];
export const REPARASJONSTYPE_NAVN: Record<Reparasjonstype, string> = {
  bremser: "Bremser",
  batteri_12v: "12V-batteri",
  elektronikk: "Elektronikk",
  karosseri: "Karosseri",
  annet: "Annet",
};

export const BETALINGSFREKVENSER = ["maanedlig", "kvartalsvis", "aarlig"] as const;
export type Betalingsfrekvens = (typeof BETALINGSFREKVENSER)[number];

/** Fast palett (6 farger) for bilene i grafer. Ikke blå (#5b9bff, hendelser) eller oransje (#f0a04b, løpende). */
export const BILFARGER = [
  { id: "lilla", hex: "#b48cff" },
  { id: "turkis", hex: "#3fd0c0" },
  { id: "rosa", hex: "#f27fb1" },
  { id: "lime", hex: "#a6d84b" },
  { id: "gul", hex: "#e8d44d" },
  { id: "gra", hex: "#a3acb9" },
] as const;
export type BilfargeId = (typeof BILFARGER)[number]["id"];
