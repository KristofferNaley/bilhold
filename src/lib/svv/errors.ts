import type { KjoretoydataResponse } from "./types";

export type SvvFeilkode =
  | "ugyldig_regnr"
  | "mangler_nokkel"
  | "ukjent_regnr"
  | "ikke_tilgjengelig"
  | "ugyldig_nokkel"
  | "kvote_brukt_opp"
  | "ugyldig_foresporsel"
  | "nettverk"
  | "ukjent_feil";

export interface SvvFeil {
  kode: SvvFeilkode;
  status?: number;
  retryAfter?: string | null;
}

/**
 * Tolker HTTP-status og body fra SVV. Dokumentasjonen og OpenAPI-specen er ikke helt
 * samstemte, så vi håndterer begge:
 *   200 OK · 204 ingen treff · 400 ugyldig input · 403 ugyldig/sperret nøkkel
 *   429 kvote brukt opp (docs) · 422 kvote overskredet, Retry-After (spec)
 *   body.feilmelding = "OPPLYSNINGER_IKKE_TILGJENGELIGE"
 * Returnerer null når svaret er OK.
 */
export function tolkSvar(status: number, body: KjoretoydataResponse | null, retryAfter: string | null): SvvFeil | null {
  switch (status) {
    case 200:
      break;
    case 204:
    case 404:
      return { kode: "ukjent_regnr", status };
    case 400:
      return { kode: "ugyldig_foresporsel", status };
    case 401:
    case 403:
      return { kode: "ugyldig_nokkel", status };
    case 422:
    case 429:
      return { kode: "kvote_brukt_opp", status, retryAfter };
    default:
      return { kode: "ukjent_feil", status };
  }
  if (!body) return { kode: "ukjent_feil", status };
  if (body.feilmelding) {
    return body.feilmelding === "OPPLYSNINGER_IKKE_TILGJENGELIGE"
      ? { kode: "ikke_tilgjengelig", status }
      : { kode: "ukjent_regnr", status };
  }
  if (!body.kjoretoydataListe?.length) return { kode: "ukjent_regnr", status };
  return null;
}

/** Forståelig norsk melding til brukeren. */
export function feilmelding(f: SvvFeil): string {
  switch (f.kode) {
    case "ugyldig_regnr":
      return "Registreringsnummeret ser ikke riktig ut. Det skal være 2–7 bokstaver og tall, f.eks. EB12345.";
    case "mangler_nokkel":
      return "SVV-nøkkel er ikke satt opp. Fyll inn opplysningene manuelt, eller be administrator legge inn en nøkkel under Admin → Integrasjoner.";
    case "ukjent_regnr":
      return "Fant ingen kjøretøy med dette registreringsnummeret hos Statens vegvesen. Eldre eller avregistrerte biler kan mangle – fyll inn manuelt.";
    case "ikke_tilgjengelig":
      return "Statens vegvesen kan ikke utlevere opplysninger om dette kjøretøyet. Fyll inn manuelt.";
    case "ugyldig_nokkel":
      return "Statens vegvesen avviste API-nøkkelen. Administrator må sjekke at den er riktig og aktiv.";
    case "kvote_brukt_opp":
      return "Dagskvoten for oppslag hos Statens vegvesen er brukt opp. Prøv igjen etter midnatt.";
    case "ugyldig_foresporsel":
      return "Statens vegvesen avviste forespørselen. Sjekk registreringsnummeret.";
    case "nettverk":
      return "Fikk ikke kontakt med Statens vegvesen. Prøv igjen om litt.";
    case "ukjent_feil":
      return `Uventet svar fra Statens vegvesen${f.status ? ` (HTTP ${f.status})` : ""}. Prøv igjen senere.`;
  }
}
