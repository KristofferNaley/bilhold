/**
 * Delvise typer for Statens vegvesens enkeltoppslag-API.
 * Kilde: OpenAPI-spesifikasjonen på
 *   https://akfell-datautlevering.atlas.vegvesen.no/v3/api-docs/Enkeltoppslag
 * Bare feltene vi leser er typet. Hele svaret lagres urørt i vehicle.svv_snapshot.
 */

export interface KodeverkType {
  kodeBeskrivelse?: string;
  kodeNavn?: string;
  kodeTypeId?: string;
  kodeVerdi?: string;
}

export interface EnkeltOppslagKjoretoydata {
  kjoretoyId?: { kjennemerke?: string; understellsnummer?: string; kuid?: string };
  forstegangsregistrering?: { registrertForstegangNorgeDato?: string };
  registrering?: {
    registreringsstatus?: KodeverkType;
    registrertForstegangPaEierskap?: string; // date-time
    fomTidspunkt?: string;
    avregistrertSidenDato?: string; // date-time
  };
  godkjenning?: {
    forstegangsGodkjenning?: { forstegangRegistrertDato?: string };
    tekniskGodkjenning?: {
      kjoretoyklassifisering?: { beskrivelse?: string };
      tekniskeData?: {
        generelt?: {
          merke?: Array<{ merke?: string; merkeKode?: string }>;
          handelsbetegnelse?: string[];
          typebetegnelse?: string;
        };
        miljodata?: {
          miljoOgdrivstoffGruppe?: Array<{ drivstoffKodeMiljodata?: KodeverkType }>;
        };
        motorOgDrivverk?: {
          motor?: Array<{ drivstoff?: Array<{ drivstoffKode?: KodeverkType }> }>;
        };
      };
    };
  };
  periodiskKjoretoyKontroll?: { kontrollfrist?: string; sistGodkjent?: string };
}

export interface KjoretoydataResponse {
  feilmelding?: string;
  kjoretoydataListe?: EnkeltOppslagKjoretoydata[];
}
