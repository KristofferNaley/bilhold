import {
  pgTable,
  pgEnum,
  serial,
  integer,
  smallint,
  text,
  date,
  timestamp,
  jsonb,
  boolean,
  numeric,
  index,
  uniqueIndex,
  primaryKey,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/*
 * Konvensjoner
 * - Alle beløp er heltall i øre.
 * - Datoer uten klokkeslett er `date` i modus "string" (ÅÅÅÅ-MM-DD) for å unngå tidssonefeil.
 * - Tabellene er flate, slik at CSV-eksport per tabell blir enkel senere.
 */

import { KATEGORIER, LADESTEDER, REPARASJONSTYPER, BETALINGSFREKVENSER, BILFARGER, DATO_PRESISJONER, DOKUMENTTYPER, AVSLUTNINGER, type Kategori, type Ladested, type DatoPresisjon, type Dokumenttype, type Avslutning } from "../lib/kategorier";
export { KATEGORIER, LADESTEDER, BETALINGSFREKVENSER, BILFARGER, DATO_PRESISJONER, DOKUMENTTYPER, AVSLUTNINGER, type Kategori, type DatoPresisjon, type Dokumenttype, type Avslutning };

export const kategoriEnum = pgEnum("kategori", KATEGORIER);
export const betalingsfrekvensEnum = pgEnum("betalingsfrekvens", BETALINGSFREKVENSER);
export const ladestedEnum = pgEnum("ladested", LADESTEDER);
export const reparasjonstypeEnum = pgEnum("reparasjonstype", REPARASJONSTYPER);
export const kostnadstypeEnum = pgEnum("kostnadstype", ["hendelse", "lopende"]);
export const forbrukEnhetEnum = pgEnum("forbruk_enhet", ["kwh_per_100km", "l_per_mil"]);
export const odometerKildeEnum = pgEnum("odometer_kilde", ["manuell", "oppforing", "dokument"]);
export const vedleggTypeEnum = pgEnum("vedlegg_type", ["bilde", "pdf"]);
export const datoPresisjonEnum = pgEnum("dato_presisjon", DATO_PRESISJONER);
export const dokumenttypeEnum = pgEnum("dokumenttype", DOKUMENTTYPER);
export const avslutningEnum = pgEnum("avslutning", AVSLUTNINGER);

const opprettet = () => timestamp("opprettet", { withTimezone: true }).notNull().defaultNow();

/**
 * Kostnadstype per kategori: «hendelse» (enkeltstående) eller «lopende» (jevnlig).
 * Kilden til sannheten i databasen. `KATEGORI_GRUPPE` i lib/kategorier.ts speiler tabellen for klientkode,
 * og en test sjekker at de er like. `kode` er tekst (ikke enum) så nye kategorier kan seedes i samme migrasjon som de opprettes.
 */
export const kategoriType = pgTable("kategori_type", {
  kode: text("kode").primaryKey(),
  type: kostnadstypeEnum("type").notNull(),
});

/*
 * Brukere og tilgang
 * - Tilgang til en bil går via vehicle_member (bil, bruker, rolle), ikke en eier-kolonne på bilen.
 *   Da kan deling legges til senere som nye rader med rolle "redigerer" eller "leser".
 * - I fase 1 opprettes bare "eier" (den som legger inn bilen).
 */
export const ROLLER = ["eier", "redigerer", "leser"] as const;
export type Rolle = (typeof ROLLER)[number];
export const rolleEnum = pgEnum("bil_rolle", ROLLER);

export const appUser = pgTable("app_user", {
  id: serial("id").primaryKey(),
  // Lagres med små bokstaver. Første bruker heter "admin" til eieren setter e-post.
  epost: text("epost").notNull().unique(),
  navn: text("navn").notNull(),
  // Null bare for admin rett etter migrering; settes i førstegangsoppsettet
  passordHash: text("passord_hash"),
  erAdmin: boolean("er_admin").notNull().default(false),
  aktiv: boolean("aktiv").notNull().default(true),
  // Økes ved passordbytte/deaktivering, så eksisterende sesjoner blir ugyldige
  sessionVersjon: integer("session_versjon").notNull().default(1),
  sistInnlogget: timestamp("sist_innlogget", { withTimezone: true }),
  // Hvor mange dager før en frist (EU-kontroll, service, påminnelse) den vises i handlingslisten
  fristDager: integer("frist_dager").notNull().default(30),
  // Siste måned (ÅÅÅÅ-MM) brukeren er ferdig varslet om km-stand, så varselet kommer høyst én gang i måneden
  kmVarselMaaned: text("km_varsel_maaned"),
  opprettet: opprettet(),
});

/** Nettlesere og telefoner som har slått på push-varsler. Én rad per enhet. */
export const pushAbonnement = pgTable(
  "push_abonnement",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => appUser.id, { onDelete: "cascade" }),
    endepunkt: text("endepunkt").notNull().unique(), // adressen hos Apple, Google, Mozilla eller Microsoft
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    opprettet: opprettet(),
  },
  (t) => [index("push_abonnement_user_idx").on(t.userId)],
);

export const vehicleMember = pgTable(
  "vehicle_member",
  {
    vehicleId: integer("vehicle_id")
      .notNull()
      .references((): AnyPgColumn => vehicle.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => appUser.id, { onDelete: "cascade" }),
    rolle: rolleEnum("rolle").notNull(),
    opprettet: opprettet(),
  },
  (t) => [primaryKey({ columns: [t.vehicleId, t.userId] }), index("vehicle_member_user_idx").on(t.userId)],
);

export const invitasjon = pgTable("invitasjon", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  notat: text("notat"), // f.eks. hvem den er til
  opprettetAv: integer("opprettet_av")
    .notNull()
    .references(() => appUser.id, { onDelete: "cascade" }),
  utloper: timestamp("utloper", { withTimezone: true }).notNull(),
  bruktAv: integer("brukt_av").references(() => appUser.id, { onDelete: "set null" }),
  bruktTidspunkt: timestamp("brukt_tidspunkt", { withTimezone: true }),
  opprettet: opprettet(),
});

export const vehicle = pgTable(
  "vehicle",
  {
    id: serial("id").primaryKey(),
    regnr: text("regnr").notNull(),
    merke: text("merke").notNull(),
    modell: text("modell").notNull(),
    aarsmodell: integer("aarsmodell"),
    drivstofftype: text("drivstofftype"),
    // Kjøpsopplysninger kan mangle for eldre biler; beregninger viser da "ikke beregnet"
    kjopsdato: date("kjopsdato", { mode: "string" }),
    kjopspris: integer("kjopspris"), // øre, uten omregistreringsavgift
    omregistreringsavgift: integer("omregistreringsavgift"), // øre
    // true når avgiften også ligger som oppføring i loggboken, så den ikke telles to ganger
    omregistreringFortSomUtgift: boolean("omregistrering_fort_som_utgift").notNull().default(false),
    startKm: integer("start_km"),
    startKmAnslag: boolean("start_km_anslag").notNull().default(false),
    // Slutt på eierskapet: salgsdato er sluttdato også ved vraking; salgspris er da vrakpant
    salgsdato: date("salgsdato", { mode: "string" }),
    avslutning: avslutningEnum("avslutning"), // null mens bilen er aktiv
    salgspris: integer("salgspris"), // øre
    sluttKm: integer("slutt_km"),
    sluttKmAnslag: boolean("slutt_km_anslag").notNull().default(false),
    notat: text("notat"),
    // Fra kjøpe-/salgskontrakt
    selger: text("selger"),
    kjoper: text("kjoper"),
    bruktimportert: boolean("bruktimportert"),
    tilbehor: text("tilbehor"), // f.eks. vinterhjul, ladekabler
    serviceavtale: text("serviceavtale"), // f.eks. "Møller, 3 år / 45 000 km"
    tidligereSkader: text("tidligere_skader"),
    hovedbildeId: integer("hovedbilde_id").references((): AnyPgColumn => attachment.id, {
      onDelete: "set null",
    }),
    // Bildets fokuspunkt i prosent (50/50 = midten). Brukes som object-position, så vertikale bilder kan vises uten å kappe bilen.
    hovedbildeFokusX: smallint("hovedbilde_fokus_x").notNull().default(50),
    hovedbildeFokusY: smallint("hovedbilde_fokus_y").notNull().default(50),
    // Understellsnummer. Fylles fra SVV når det mangler; feltKilder.vin er "svv" når verdien kom derfra
    vin: text("vin"),
    // Visning og bruk
    kallenavn: text("kallenavn"),
    farge: text("farge"), // id fra BILFARGER
    // Eksplisitt aktiv bil (én per eier, håndheves i kode). Fylt fra tidligere utledning ved migrering.
    erAktivBil: boolean("er_aktiv_bil").notNull().default(false),
    // Hvilke felt som kom fra SVV eller er overstyrt manuelt: { merke: { kilde: "svv" | "manuell", tidspunkt: ISO } }
    feltKilder: jsonb("felt_kilder").$type<Record<string, { kilde: "svv" | "manuell"; tidspunkt: string }>>().notNull().default({}),
    svvSnapshot: jsonb("svv_snapshot"),
    svvHentet: timestamp("svv_hentet", { withTimezone: true }),
    // Trukket ut fra svv_snapshot.periodiskKjoretoyKontroll
    euFrist: date("eu_frist", { mode: "string" }),
    euSistGodkjent: date("eu_sist_godkjent", { mode: "string" }),
    // Registreringsstatus fra SVV, f.eks. "Registrert", "Avregistrert", "Vraket"
    svvStatus: text("svv_status"),
    svvAvregistrert: date("svv_avregistrert", { mode: "string" }),
    // Myk sletting: bilen skjules og kan gjenopprettes i 30 dager (se tjenester.ts)
    slettet: timestamp("slettet", { withTimezone: true }),
    opprettet: opprettet(),
    oppdatert: timestamp("oppdatert", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("vehicle_regnr_idx").on(t.regnr)],
);

/**
 * Forsikringsavtaler for en bil, etter hverandre i tid. Gjeldende avtale utledes av datoene (lib/calc/avtaler.ts),
 * så en avtale kan legges inn før den starter. Periodene overlapper aldri (håndheves i lib/forsikring-tjenester.ts).
 */
export const forsikringsavtale = pgTable(
  "forsikringsavtale",
  {
    id: serial("id").primaryKey(),
    vehicleId: integer("vehicle_id").notNull().references((): AnyPgColumn => vehicle.id, { onDelete: "cascade" }),
    selskap: text("selskap"),
    fraDato: date("fra_dato", { mode: "string" }), // null = ukjent start
    tilDato: date("til_dato", { mode: "string" }), // siste dag avtalen gjelder; null = løpende
    // Km oppgitt av brukeren. Mangler de, utledes de fra naboavtalen eller avlesningene.
    startKm: integer("start_km"),
    sluttKm: integer("slutt_km"),
    premie: integer("premie"), // øre per år
    kmGrense: integer("km_grense"), // km per år
    egenandel: integer("egenandel"), // øre
    fornyelse: date("fornyelse", { mode: "string" }),
    betaling: betalingsfrekvensEnum("betaling"),
    // Trafikkforsikringsavgiften slik selskapet oppgir den: øre per måned, kvartal eller år
    tfaBelop: integer("tfa_belop"),
    tfaFrekvens: betalingsfrekvensEnum("tfa_frekvens"),
    // true = avgiften er en del av `premie`, false = den kommer i tillegg
    tfaIPremien: boolean("tfa_i_premien").notNull().default(true),
    opprettet: opprettet(),
  },
  (t) => [index("forsikringsavtale_vehicle_idx").on(t.vehicleId, t.fraDato)],
);

/** Fast kostnad som genererer en oppføring per periode (månedlig/kvartalsvis/årlig). Alltid en løpende kategori. */
export const gjentakendePost = pgTable(
  "gjentakende_post",
  {
    id: serial("id").primaryKey(),
    vehicleId: integer("vehicle_id").notNull().references((): AnyPgColumn => vehicle.id, { onDelete: "cascade" }),
    kategori: kategoriEnum("kategori").notNull(),
    beskrivelse: text("beskrivelse"),
    belop: integer("belop").notNull(), // øre per periode
    frekvens: betalingsfrekvensEnum("frekvens").notNull(),
    startDato: date("start_dato", { mode: "string" }).notNull(),
    sluttDato: date("slutt_dato", { mode: "string" }),
    aktiv: boolean("aktiv").notNull().default(true),
    // Satt når posten er laget fra forsikringsskjemaet; da holdes den i takt med avtalen den hører til
    erForsikring: boolean("er_forsikring").notNull().default(false),
    forsikringsavtaleId: integer("forsikringsavtale_id").references(() => forsikringsavtale.id, { onDelete: "set null" }),
    // Siste periode det er generert for. Perioder til og med denne datoen lages ikke på nytt, så en oppføring brukeren har slettet kommer ikke tilbake.
    genertTil: date("generert_til", { mode: "string" }),
    opprettet: opprettet(),
  },
  (t) => [index("gjentakende_post_vehicle_idx").on(t.vehicleId)],
);

export const entry = pgTable(
  "entry",
  {
    id: serial("id").primaryKey(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicle.id, { onDelete: "cascade" }),
    dato: date("dato", { mode: "string" }).notNull(),
    // dag = eksakt; maaned/aar = dato er 1. i perioden; eierperiode = ukjent tidspunkt i eierperioden
    datoPresisjon: datoPresisjonEnum("dato_presisjon").notNull().default("dag"),
    km: integer("km"),
    kategori: kategoriEnum("kategori").notNull(),
    belop: integer("belop").notNull(), // øre
    verksted: text("verksted"),
    notat: text("notat"),
    kilde: text("kilde"), // faktura, kvittering, regneark …
    // Bare for kategori «lading». kr/kWh = belop / kwh; ore_per_kwh lagres som oppgitt (øre per kWh).
    kwh: numeric("kwh", { precision: 9, scale: 2, mode: "number" }),
    orePerKwh: numeric("ore_per_kwh", { precision: 8, scale: 2, mode: "number" }),
    ladested: ladestedEnum("ladested"),
    // Bare for kategori «reparasjon». Null når typen ikke er valgt.
    reparasjonstype: reparasjonstypeEnum("reparasjonstype"),
    // Satt når oppføringen er generert av en gjentakende post. (post, periodestart) er unik, så jobben er idempotent.
    gjentakendePostId: integer("gjentakende_post_id").references(() => gjentakendePost.id, { onDelete: "set null" }),
    gjentakendePeriode: date("gjentakende_periode", { mode: "string" }),
    opprettet: opprettet(),
  },
  (t) => [
    index("entry_vehicle_dato_idx").on(t.vehicleId, t.dato),
    uniqueIndex("entry_gjentakende_uq").on(t.gjentakendePostId, t.gjentakendePeriode).where(sql`${t.gjentakendePostId} is not null`),
  ],
);

export const odometerReading = pgTable(
  "odometer_reading",
  {
    id: serial("id").primaryKey(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicle.id, { onDelete: "cascade" }),
    // Satt når avlesningen er laget automatisk fra en oppføring (kilde = oppforing)
    entryId: integer("entry_id").references(() => entry.id, { onDelete: "cascade" }),
    // Satt når avlesningen kommer fra et dokument (kilde = dokument); forsvinner med dokumentet
    attachmentId: integer("attachment_id").references((): AnyPgColumn => attachment.id, { onDelete: "cascade" }),
    dato: date("dato", { mode: "string" }).notNull(),
    km: integer("km").notNull(),
    kilde: odometerKildeEnum("kilde").notNull(),
    opprettet: opprettet(),
  },
  (t) => [
    index("odometer_vehicle_idx").on(t.vehicleId, t.km),
    uniqueIndex("odometer_entry_uq").on(t.entryId).where(sql`${t.entryId} is not null`),
    uniqueIndex("odometer_attachment_uq").on(t.attachmentId).where(sql`${t.attachmentId} is not null`),
  ],
);

export const attachment = pgTable(
  "attachment",
  {
    id: serial("id").primaryKey(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references((): AnyPgColumn => vehicle.id, { onDelete: "cascade" }),
    entryId: integer("entry_id").references(() => entry.id, { onDelete: "set null" }),
    // Polise, vilkår o.l. Slettes avtalen, blir filen liggende blant bilens dokumenter
    forsikringsavtaleId: integer("forsikringsavtale_id").references((): AnyPgColumn => forsikringsavtale.id, { onDelete: "set null" }),
    filsti: text("filsti").notNull(), // relativ til UPLOAD_DIR, f.eks. "3/abc.jpg"
    thumbFilsti: text("thumb_filsti"),
    type: vedleggTypeEnum("type").notNull(),
    mime: text("mime").notNull(),
    storrelse: integer("storrelse").notNull(), // bytes
    originalnavn: text("originalnavn").notNull(),
    dokumenttype: dokumenttypeEnum("dokumenttype"),
    // Metadata om selve dokumentet. `tittel` er eget navn; null gir automatisk navn (lib/dokumentnavn.ts).
    tittel: text("tittel"),
    dokumentDato: date("dokument_dato", { mode: "string" }),
    km: integer("km"),
    leverandor: text("leverandor"),
    opprettet: opprettet(),
  },
  (t) => [index("attachment_vehicle_idx").on(t.vehicleId), index("attachment_entry_idx").on(t.entryId), index("attachment_forsikringsavtale_idx").on(t.forsikringsavtaleId)],
);

export const valuation = pgTable(
  "valuation",
  {
    id: serial("id").primaryKey(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicle.id, { onDelete: "cascade" }),
    dato: date("dato", { mode: "string" }).notNull(),
    estimertVerdi: integer("estimert_verdi").notNull(), // øre
    kilde: text("kilde"),
    opprettet: opprettet(),
  },
  (t) => [index("valuation_vehicle_dato_idx").on(t.vehicleId, t.dato)],
);

export const reminder = pgTable(
  "reminder",
  {
    id: serial("id").primaryKey(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicle.id, { onDelete: "cascade" }),
    // Fritekst, f.eks. "service", "dekkskift", "eu_kontroll". eu_kontroll bruker vehicle.eu_frist.
    type: text("type").notNull(),
    intervallKm: integer("intervall_km"),
    intervallMnd: integer("intervall_mnd"),
    sistUtfortDato: date("sist_utfort_dato", { mode: "string" }),
    sistUtfortKm: integer("sist_utfort_km"),
    aktiv: boolean("aktiv").notNull().default(true),
    opprettet: opprettet(),
  },
  (t) => [index("reminder_vehicle_idx").on(t.vehicleId)],
);

/*
 * OAuth 2.1 for MCP-connector (claude.ai). Klienter registrerer seg selv (RFC 7591),
 * men får bare tokens etter at eieren har godkjent med passordet sitt.
 * Koder og tokens lagres kun som SHA-256-hash.
 */
export const oauthClient = pgTable("oauth_client", {
  id: text("id").primaryKey(),
  navn: text("navn").notNull(),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  opprettet: opprettet(),
});

export const oauthCode = pgTable("oauth_code", {
  kodeHash: text("kode_hash").primaryKey(),
  clientId: text("client_id")
    .notNull()
    .references(() => oauthClient.id, { onDelete: "cascade" }),
  userId: integer("user_id")
    .notNull()
    .references(() => appUser.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  utloper: timestamp("utloper", { withTimezone: true }).notNull(),
  opprettet: opprettet(),
});

export const oauthToken = pgTable(
  "oauth_token",
  {
    id: serial("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => appUser.id, { onDelete: "cascade" }),
    accessHash: text("access_hash").notNull(),
    accessUtloper: timestamp("access_utloper", { withTimezone: true }).notNull(),
    refreshHash: text("refresh_hash").notNull(),
    refreshUtloper: timestamp("refresh_utloper", { withTimezone: true }).notNull(),
    sistBrukt: timestamp("sist_brukt", { withTimezone: true }),
    opprettet: opprettet(),
  },
  (t) => [uniqueIndex("oauth_token_access_uq").on(t.accessHash), uniqueIndex("oauth_token_refresh_uq").on(t.refreshHash)],
);

/** Slettede oppføringer beholdes i 30 dager og kan gjenopprettes. */
export const slettetOppforing = pgTable(
  "slettet_oppforing",
  {
    id: serial("id").primaryKey(),
    vehicleId: integer("vehicle_id")
      .notNull()
      .references(() => vehicle.id, { onDelete: "cascade" }),
    entryId: integer("entry_id").notNull(), // opprinnelig id, gjenbrukes ved gjenoppretting
    data: jsonb("data").$type<Record<string, unknown>>().notNull(), // hele raden
    vedleggIder: jsonb("vedlegg_ider").$type<number[]>().notNull(),
    slettetAv: integer("slettet_av").references(() => appUser.id, { onDelete: "set null" }),
    slettet: timestamp("slettet", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("slettet_oppforing_vehicle_idx").on(t.vehicleId)],
);

/** Engangs opplastingslenke (f.eks. fra Claude), gyldig en kort periode for én bil. */
export const opplastingslenke = pgTable("opplastingslenke", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: integer("user_id")
    .notNull()
    .references(() => appUser.id, { onDelete: "cascade" }),
  vehicleId: integer("vehicle_id")
    .notNull()
    .references(() => vehicle.id, { onDelete: "cascade" }),
  entryId: integer("entry_id").references(() => entry.id, { onDelete: "set null" }),
  dokumenttype: dokumenttypeEnum("dokumenttype"),
  utloper: timestamp("utloper", { withTimezone: true }).notNull(),
  antallFiler: integer("antall_filer").notNull().default(0),
  opprettet: opprettet(),
});

/** Hva en import (f.eks. SkyttelPASS) dekker. Brukes til å varsle når importen ikke dekker hele forrige måned. */
export const importLogg = pgTable(
  "import_logg",
  {
    id: serial("id").primaryKey(),
    vehicleId: integer("vehicle_id").notNull().references(() => vehicle.id, { onDelete: "cascade" }),
    kilde: text("kilde").notNull(), // f.eks. "skyttelpass"
    dekkerFra: date("dekker_fra", { mode: "string" }).notNull(),
    dekkerTil: date("dekker_til", { mode: "string" }).notNull(),
    antall: integer("antall").notNull().default(0),
    opprettet: opprettet(),
  },
  (t) => [index("import_logg_vehicle_idx").on(t.vehicleId, t.kilde)],
);

/** Bil man vurderer å kjøpe. Ikke en del av bilparken. Beløp i øre. Bom, parkering og km hentes fra faktisk bruk. */
export const kandidat = pgTable("kandidat", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => appUser.id, { onDelete: "cascade" }),
  navn: text("navn").notNull(),
  pris: integer("pris").notNull(),
  forsikringPerAar: integer("forsikring_per_aar"),
  verditapPerAar: integer("verditap_per_aar"),
  forbruk: numeric("forbruk", { precision: 6, scale: 2, mode: "number" }),
  forbrukEnhet: forbrukEnhetEnum("forbruk_enhet"),
  // Energipris i øre per kWh (elbil) eller per liter. Mangler den, brukes eget snitt kr/kWh fra lading for elbiler.
  energipris: numeric("energipris", { precision: 8, scale: 2, mode: "number" }),
  notat: text("notat"),
  opprettet: opprettet(),
});

export type Vehicle = typeof vehicle.$inferSelect;
export type NewVehicle = typeof vehicle.$inferInsert;
export type Forsikringsavtale = typeof forsikringsavtale.$inferSelect;
export type Entry = typeof entry.$inferSelect;
export type NewEntry = typeof entry.$inferInsert;
export type OdometerReading = typeof odometerReading.$inferSelect;
export type Attachment = typeof attachment.$inferSelect;
export type Valuation = typeof valuation.$inferSelect;
export type Reminder = typeof reminder.$inferSelect;
export type AppUser = typeof appUser.$inferSelect;

/** Innstillinger for hele installasjonen. Hemmeligheter lagres kryptert (lib/hemmelighet.ts). */
export const innstilling = pgTable("innstilling", {
  nokkel: text("nokkel").primaryKey(),
  verdi: text("verdi").notNull(),
  oppdatert: timestamp("oppdatert", { withTimezone: true }).notNull().defaultNow(),
});

export const HENDELSE_TYPER = ["innlogging", "mcp", "svv", "system"] as const;
export type HendelseType = (typeof HENDELSE_TYPER)[number];

// Logg for admin. Slettes etter 90 dager (lib/logg.ts).
export const hendelse = pgTable(
  "hendelse",
  {
    id: serial("id").primaryKey(),
    tid: timestamp("tid", { withTimezone: true }).notNull().defaultNow(),
    type: text("type").$type<HendelseType>().notNull(),
    brukerId: integer("bruker_id").references(() => appUser.id, { onDelete: "cascade" }),
    ok: boolean("ok").notNull().default(true),
    detalj: text("detalj").notNull(),
  },
  (t) => [index("hendelse_tid_idx").on(t.tid)],
);
