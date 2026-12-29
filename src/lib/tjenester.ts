import "server-only";
/**
 * Tjenestelag for innlegging. Brukes av både skjemaene i appen og MCP-verktøyene,
 * slik at reglene (km ≥ km ved kjøp, påminnelser, km-synk) bare finnes ett sted.
 * Kaster Valideringsfeil med norsk melding.
 */
import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { bilavlesninger, medBilavlesninger, sikreAvlesninger } from "./calc/bilavlesninger";
import { attachment, entry, odometerReading, reminder, slettetOppforing, valuation, vehicle, vehicleMember, type Entry, type Kategori, type Vehicle } from "@/db/schema";
import { synkEtterSletting } from "./dokumenter";
import { krevBil, krevOppforing, type Nivaa } from "./tilgang";
import { BILFARGER, KATEGORIER, type Avslutning, type DatoPresisjon, type Ladested, type Reparasjonstype } from "./kategorier";
import { oppdaterOppforing as oppdaterOppforingDb } from "@/db/queries";
import { opprettOppforing, synkKmFraOppforing } from "@/db/queries";
import { Valideringsfeil } from "./skjema";
import { slaaOppRegnr } from "./svv/client";
import { feilmelding } from "./svv/errors";
import { brukVinFraSvv, erGyldigRegnr, normaliserRegnr } from "./svv/extract";
import { erEuKontroll } from "./reminders";

export { Valideringsfeil };

/** Påminnelsestyper som naturlig hører til en kategori. */
export const PAAMINNELSE_FOR: Partial<Record<Kategori, string[]>> = {
  service: ["service"],
  eu_kontroll: ["eu_kontroll"],
  dekk: ["dekkskift", "dekkrotasjon"],
};

export function oppdaterSider(vehicleId?: number) {
  revalidatePath("/", "layout");
  if (vehicleId) revalidatePath(`/biler/${vehicleId}`);
}

/** Bilen, hvis brukeren har skrivetilgang. Kaster Valideringsfeil ellers. */
export async function skrivbarBil(userId: number, vehicleId: number): Promise<Vehicle> {
  return (await krevBil(userId, vehicleId, "skriv")).bil;
}

/** Brukerens nåværende bil (aktiv, nyest kjøpsdato), brukt når bil ikke er oppgitt. */
export async function standardBil(userId: number): Promise<Vehicle> {
  const [r] = await db
    .select({ bil: vehicle })
    .from(vehicle)
    .innerJoin(vehicleMember, and(eq(vehicleMember.vehicleId, vehicle.id), eq(vehicleMember.userId, userId)))
    .where(and(isNull(vehicle.salgsdato), isNull(vehicle.slettet)))
    .orderBy(desc(vehicle.erAktivBil), desc(vehicle.kjopsdato), desc(vehicle.id))
    .limit(1);
  if (!r) throw new Valideringsfeil("Du har ingen aktiv bil registrert. Oppgi bil eller legg inn en bil først.");
  return r.bil;
}

/** Oppgitt bil (med tilgangssjekk), ellers brukerens nåværende bil. */
export async function velgBil(userId: number, vehicleId: number | null | undefined, nivaa: Nivaa = "skriv"): Promise<Vehicle> {
  if (vehicleId) return (await krevBil(userId, vehicleId, nivaa)).bil;
  const b = await standardBil(userId);
  await krevBil(userId, b.id, nivaa);
  return b;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
function sjekkDato(d: string, label: string): string {
  if (!ISO.test(d) || Number.isNaN(Date.parse(d))) throw new Valideringsfeil(`${label} må være ÅÅÅÅ-MM-DD.`);
  return d;
}

// --- Oppføringer ---

export interface NyOppforing {
  userId: number;
  vehicleId: number;
  dato: string;
  kategori: Kategori;
  belop: number; // øre
  km: number | null;
  verksted: string | null;
  notat: string | null;
  datoPresisjon?: DatoPresisjon;
  kilde?: string | null;
  /** Påminnelse-id-er som skal markeres utført, eller "auto" for de som hører til kategorien */
  markerUtfort?: number[] | "auto";
  /** Bare for kategori «lading» */
  lading?: { kwh: number; orePerKwh: number; sted: Ladested };
  /** Bare for kategori «reparasjon» */
  reparasjonstype?: Reparasjonstype | null;
}

export function sjekkReparasjonstype(kategori: Kategori, type: Reparasjonstype | null | undefined) {
  if (type && kategori !== "reparasjon") throw new Valideringsfeil("Reparasjonstype gjelder bare kategorien «reparasjon».");
}

/**
 * Normaliserer dato etter presisjon: måned → 1. i måneden, år → 1. januar, eierperiode → kjøpsdato
 * (eller oppgitt dato hvis kjøpsdato mangler). Dato brukes til sortering; presisjonen til visning og statistikk.
 */
export function normaliserDato(dato: string | null | undefined, presisjon: DatoPresisjon, kjopsdato: string | null): string {
  if (presisjon === "eierperiode") {
    const d = kjopsdato ?? dato;
    if (!d) throw new Valideringsfeil("Oppgi en dato eller sett kjøpsdato på bilen når tidspunktet er ukjent.");
    return sjekkDato(d, "Dato");
  }
  if (!dato) throw new Valideringsfeil("Dato må fylles ut.");
  if (presisjon === "aar" && /^\d{4}$/.test(dato)) return `${dato}-01-01`;
  if (presisjon === "maaned" && /^\d{4}-\d{2}$/.test(dato)) return `${dato}-01`;
  sjekkDato(dato, "Dato");
  if (presisjon === "aar") return `${dato.slice(0, 4)}-01-01`;
  if (presisjon === "maaned") return `${dato.slice(0, 7)}-01`;
  return dato;
}

function sjekkKmMotBil(km: number | null | undefined, bil: Vehicle) {
  if (km != null && bil.startKm != null && km < bil.startKm) {
    throw new Valideringsfeil(`Km-stand (${km}) kan ikke være lavere enn km ved kjøp (${bil.startKm}).`);
  }
}

export async function registrerOppforing(d: NyOppforing): Promise<{ entry: Entry; utfort: string[] }> {
  const bil = await skrivbarBil(d.userId, d.vehicleId);
  const presisjon = d.datoPresisjon ?? "dag";
  const dato = normaliserDato(d.dato, presisjon, bil.kjopsdato);
  if (d.belop < 0) throw new Valideringsfeil("Beløp kan ikke være negativt.");
  sjekkKmMotBil(d.km, bil);
  if (d.lading && d.kategori !== "lading") throw new Valideringsfeil("kWh, pris per kWh og sted gjelder bare kategorien «lading».");
  sjekkReparasjonstype(d.kategori, d.reparasjonstype);
  const e = await opprettOppforing(db, {
    vehicleId: bil.id,
    dato,
    datoPresisjon: presisjon,
    kilde: d.kilde?.trim() || null,
    kategori: d.kategori,
    belop: d.belop,
    km: d.km,
    verksted: d.verksted,
    notat: d.notat,
    kwh: d.lading?.kwh ?? null,
    orePerKwh: d.lading?.orePerKwh ?? null,
    ladested: d.lading?.sted ?? null,
    reparasjonstype: d.reparasjonstype ?? null,
  });
  // Påminnelser markeres bare ut fra eksakte datoer
  const utfort = presisjon === "dag" ? await markerPaaminnelserUtfort(bil.id, d.kategori, d.markerUtfort, dato, d.km) : [];
  return { entry: e, utfort };
}

async function markerPaaminnelserUtfort(
  vehicleId: number,
  kategori: Kategori,
  marker: number[] | "auto" | undefined,
  dato: string,
  km: number | null,
): Promise<string[]> {
  if (!marker || (Array.isArray(marker) && marker.length === 0)) return [];
  const aktive = await db.select().from(reminder).where(and(eq(reminder.vehicleId, vehicleId), eq(reminder.aktiv, true)));
  const valgte =
    marker === "auto" ? aktive.filter((p) => PAAMINNELSE_FOR[kategori]?.includes(p.type)) : aktive.filter((p) => marker.includes(p.id));
  if (valgte.length === 0) return [];
  await db
    .update(reminder)
    .set({ sistUtfortDato: dato, ...(km != null ? { sistUtfortKm: km } : {}) })
    .where(inArray(reminder.id, valgte.map((p) => p.id)));
  return valgte.map((p) => p.type);
}

/** Finnes en identisk oppføring fra før? Brukes for å unngå dobbeltregistrering fra MCP. */
export async function finnDuplikat(d: Pick<NyOppforing, "vehicleId" | "dato" | "kategori" | "belop">): Promise<Entry | null> {
  const [e] = await db
    .select()
    .from(entry)
    .where(and(eq(entry.vehicleId, d.vehicleId), eq(entry.dato, d.dato), eq(entry.kategori, d.kategori), eq(entry.belop, d.belop)))
    .limit(1);
  return e ?? null;
}

// --- Km, verdi, påminnelser ---

export async function registrerKm(userId: number, vehicleId: number, dato: string, km: number) {
  const bil = await skrivbarBil(userId, vehicleId);
  sjekkDato(dato, "Dato");
  if (bil.startKm != null && km < bil.startKm) throw new Valideringsfeil(`Km-stand (${km}) kan ikke være lavere enn km ved kjøp (${bil.startKm}).`);
  // Ikke lavere enn forrige avlesning på eller før samme dato
  const lagrede = await db
    .select({ dato: odometerReading.dato, km: odometerReading.km, kilde: odometerReading.kilde })
    .from(odometerReading)
    .where(eq(odometerReading.vehicleId, vehicleId));
  const forrige = sikreAvlesninger(medBilavlesninger(bil, lagrede)).find((a) => a.dato <= dato);
  if (forrige && km < forrige.km) {
    throw new Valideringsfeil(`Km-stand (${km}) kan ikke være lavere enn forrige avlesning (${forrige.km} km, ${forrige.dato}).`);
  }
  const [r] = await db.insert(odometerReading).values({ vehicleId, dato, km, kilde: "manuell" }).returning();
  return r!;
}

export async function registrerVerdivurdering(userId: number, vehicleId: number, dato: string, estimertVerdi: number, kilde: string | null) {
  await skrivbarBil(userId, vehicleId);
  sjekkDato(dato, "Dato");
  if (estimertVerdi < 0) throw new Valideringsfeil("Verdi kan ikke være negativ.");
  const [v] = await db.insert(valuation).values({ vehicleId, dato, estimertVerdi, kilde }).returning();
  return v!;
}

export interface NyPaaminnelse {
  vehicleId: number;
  type: string;
  intervallKm: number | null;
  intervallMnd: number | null;
  sistUtfortDato: string | null;
  sistUtfortKm: number | null;
}

export function normaliserType(t: string): string {
  return t.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export async function registrerPaaminnelse(userId: number, p: NyPaaminnelse, id?: number) {
  await skrivbarBil(userId, p.vehicleId);
  const type = normaliserType(p.type);
  if (!type) throw new Valideringsfeil("Type må fylles ut.");
  if (!erEuKontroll(type) && !p.intervallKm && !p.intervallMnd) {
    throw new Valideringsfeil("Oppgi intervall i km, måneder eller begge.");
  }
  if (p.intervallMnd != null && (p.intervallMnd < 1 || p.intervallMnd > 240)) throw new Valideringsfeil("Intervall måneder må være 1–240.");
  if (p.sistUtfortDato) sjekkDato(p.sistUtfortDato, "Sist utført");
  const data = { ...p, type };
  if (id) {
    const [r] = await db.update(reminder).set(data).where(and(eq(reminder.id, id), eq(reminder.vehicleId, p.vehicleId))).returning();
    return r;
  }
  const [r] = await db.insert(reminder).values({ ...data, aktiv: true }).returning();
  return r!;
}

// --- Biler ---

export interface NyBil extends Omit<EndringBil, "regnr" | "merke" | "modell"> {
  regnr: string;
  merke?: string | null;
  modell?: string | null;
  hentFraSvv?: boolean;
  /** Lagre selv om SVV oppgir et annet merke/modell enn det som er oppgitt */
  godtaAvvik?: boolean;
}

export class SvvAvvik extends Valideringsfeil {
  constructor(public avvik: string[], public svv: { merke: string | null; modell: string | null }) {
    super(
      `Statens vegvesen oppgir ${[svv.merke, svv.modell].filter(Boolean).join(" ")} for dette registreringsnummeret, som ikke stemmer med det som er oppgitt (${avvik.join(", ")}). Sjekk regnr (er to tegn byttet om?). Lagre likevel med godtaAvvik/confirm_mismatch.`,
    );
  }
}

/** Grov sammenligning: "VOLKSWAGEN" ~ "Volkswagen", "GOLF" ~ "Golf GTE", "Škoda" ~ "SKODA". */
export function liknerNavn(a: string, b: string): boolean {
  const n = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const x = n(a);
  const y = n(b);
  return !x || !y || x.includes(y) || y.includes(x);
}

/** Understellsnummer og kilde fra et SVV-oppslag, eller ingenting når brukerens eget nummer skal beholdes. */
export function vinFraSvv(bil: Pick<Vehicle, "vin" | "feltKilder">, fraSvv: string | null): Partial<Pick<Vehicle, "vin" | "feltKilder">> {
  if (!fraSvv || !brukVinFraSvv(bil.vin, bil.feltKilder.vin?.kilde)) return {};
  return { vin: fraSvv.toUpperCase(), feltKilder: { ...bil.feltKilder, vin: { kilde: "svv", tidspunkt: new Date().toISOString() } } };
}

/** Oppretter bil. Med hentFraSvv fylles tomme felt fra Statens vegvesen og hele svaret lagres. */
export async function opprettBil(userId: number, b: NyBil): Promise<{ bil: Vehicle; svvMelding: string | null }> {
  const regnr = normaliserRegnr(b.regnr);
  if (!erGyldigRegnr(regnr)) throw new Valideringsfeil("Registreringsnummer må være 2–7 bokstaver og tall.");
  let svvMelding: string | null = null;
  let svv: Partial<Vehicle> = {};
  let fra: { merke?: string | null; modell?: string | null; aarsmodell?: number | null; drivstofftype?: string | null } = {};
  if (b.hentFraSvv) {
    const r = await slaaOppRegnr(regnr);
    if (r.ok) {
      fra = r.uttrekk;
      const avvik = [
        b.merke && r.uttrekk.merke && !liknerNavn(b.merke, r.uttrekk.merke) ? `merke «${b.merke}»` : null,
        b.modell && r.uttrekk.modell && !liknerNavn(b.modell, r.uttrekk.modell) ? `modell «${b.modell}»` : null,
      ].filter((x): x is string => !!x);
      if (avvik.length && !b.godtaAvvik) throw new SvvAvvik(avvik, { merke: r.uttrekk.merke, modell: r.uttrekk.modell });
      svv = {
        svvSnapshot: r.snapshot,
        svvHentet: new Date(),
        euFrist: r.uttrekk.euFrist,
        euSistGodkjent: r.uttrekk.euSistGodkjent,
        ...vinFraSvv({ vin: b.vin ?? null, feltKilder: b.feltKilder ?? {} }, r.uttrekk.understellsnummer),
        svvStatus: r.uttrekk.registreringsstatus,
        svvAvregistrert: r.uttrekk.avregistrertDato,
      };
    } else svvMelding = feilmelding(r.feil);
  }
  const merke = b.merke ?? (fra.merke ? tittel(fra.merke) : null);
  const modell = b.modell ?? fra.modell ?? null;
  if (!merke || !modell) {
    throw new Valideringsfeil(`Merke og modell mangler${svvMelding ? ` (${svvMelding})` : ""}. Oppgi dem manuelt.`);
  }
  const { regnr: _r, merke: _m, modell: _mo, hentFraSvv: _h, godtaAvvik: _g, ...rest } = b;
  const felt = {
    ...rest,
    kjopsdato: b.kjopsdato ?? null,
    kjopspris: b.kjopspris ?? null,
    omregistreringsavgift: b.omregistreringsavgift ?? null,
    startKm: b.startKm ?? null,
    salgsdato: b.salgsdato ?? null,
    avslutning: b.salgsdato ? (b.avslutning ?? "solgt") : null,
    salgspris: b.salgspris ?? null,
    sluttKm: b.sluttKm ?? null,
  };
  validerBil(felt);
  const bil = await db.transaction(async (tx) => {
    const [v] = await tx
      .insert(vehicle)
      .values({
        ...felt,
        regnr,
        merke,
        modell,
        aarsmodell: b.aarsmodell ?? fra.aarsmodell ?? null,
        drivstofftype: b.drivstofftype ?? fra.drivstofftype ?? null,
        ...svv,
      })
      .returning();
    await tx.insert(vehicleMember).values({ vehicleId: v!.id, userId, rolle: "eier" });
    return v!;
  });
  return { bil, svvMelding };
}

/** "VOLKSWAGEN" → "Volkswagen", men korte navn som "BMW" beholdes. */
export function tittel(s: string): string {
  if (s.length <= 3) return s;
  return s
    .toLowerCase()
    .split(/(\s|-)/)
    .map((w) => (w.length > 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join("");
}


// --- Endring av oppføringer ---

export interface EndringOppforing {
  dato?: string;
  datoPresisjon?: DatoPresisjon;
  kategori?: Kategori;
  belop?: number; // øre
  km?: number | null;
  verksted?: string | null;
  notat?: string | null;
  kilde?: string | null;
  reparasjonstype?: Reparasjonstype | null;
}

/** Endrer en oppføring (felter som utelates beholdes). Km-avlesningen synkes. */
export async function endreOppforing(userId: number, entryId: number, e: EndringOppforing): Promise<Entry> {
  const { entry: gammel, bil } = await krevOppforing(userId, entryId, "skriv");
  const presisjon = e.datoPresisjon ?? gammel.datoPresisjon;
  const dato = e.dato !== undefined || e.datoPresisjon !== undefined ? normaliserDato(e.dato ?? gammel.dato, presisjon, bil.kjopsdato) : gammel.dato;
  if (e.belop != null && e.belop < 0) throw new Valideringsfeil("Beløp kan ikke være negativt.");
  if (e.km !== undefined) sjekkKmMotBil(e.km, bil);
  const data: Partial<typeof entry.$inferInsert> = { dato, datoPresisjon: presisjon };
  const kategori = e.kategori ?? gammel.kategori;
  sjekkReparasjonstype(kategori, e.reparasjonstype);
  if (e.kategori) data.kategori = e.kategori;
  // Typen følger ikke med når oppføringen får en annen kategori
  if (kategori !== "reparasjon") data.reparasjonstype = null;
  else if (e.reparasjonstype !== undefined) data.reparasjonstype = e.reparasjonstype;
  if (e.belop != null) data.belop = e.belop;
  if (e.km !== undefined) data.km = e.km;
  if (e.verksted !== undefined) data.verksted = e.verksted?.trim() || null;
  if (e.notat !== undefined) data.notat = e.notat?.trim() || null;
  if (e.kilde !== undefined) data.kilde = e.kilde?.trim() || null;
  const r = await oppdaterOppforingDb(db, entryId, data);
  if (!r) throw new Valideringsfeil("Fant ikke oppføringen.");
  return r;
}

// --- Myk sletting av oppføringer ---

export const SLETTET_DAGER = 30;

async function ryddSlettede() {
  await db.delete(slettetOppforing).where(lt(slettetOppforing.slettet, new Date(Date.now() - SLETTET_DAGER * 86_400_000)));
}

/**
 * Sletter en oppføring, men tar vare på den i 30 dager. Vedleggene blir liggende på bilen
 * (frakoblet) og kobles på igjen ved gjenoppretting.
 */
export async function slettOppforingMyk(userId: number, entryId: number) {
  const { entry: e, bil } = await krevOppforing(userId, entryId, "skriv");
  await ryddSlettede();
  const vedlegg = await db.select({ id: attachment.id }).from(attachment).where(eq(attachment.entryId, e.id));
  const [s] = await db.transaction(async (tx) => {
    const rad = await tx
      .insert(slettetOppforing)
      .values({ vehicleId: bil.id, entryId: e.id, data: e as unknown as Record<string, unknown>, vedleggIder: vedlegg.map((v) => v.id), slettetAv: userId })
      .returning();
    await tx.update(attachment).set({ entryId: null }).where(eq(attachment.entryId, e.id));
    await tx.delete(entry).where(eq(entry.id, e.id)); // km-avlesningen forsvinner via cascade
    return rad;
  });
  // Et dokument med samme dato og km beholder sin plass i km-historikken
  await synkEtterSletting({ vehicleId: bil.id, dokumentDato: e.dato, km: e.km });
  return { slettetId: s!.id, entry: e, bil };
}

export async function gjenopprettOppforing(userId: number, slettetId: number) {
  const [s] = await db.select().from(slettetOppforing).where(eq(slettetOppforing.id, slettetId));
  if (!s) throw new Valideringsfeil("Fant ikke den slettede oppføringen (den kan være eldre enn 30 dager).");
  await krevBil(userId, s.vehicleId, "skriv");
  const d = s.data as unknown as Entry & { opprettet: string };
  if (!(KATEGORIER as readonly string[]).includes(d.kategori)) {
    throw new Valideringsfeil(`Den slettede oppføringen har en kategori som ikke finnes lenger («${d.kategori}»). Legg den inn på nytt som bompenger eller parkering.`);
  }
  const e = await db.transaction(async (tx) => {
    const [ny] = await tx
      .insert(entry)
      .values({
        id: d.id,
        vehicleId: s.vehicleId,
        dato: d.dato,
        datoPresisjon: d.datoPresisjon ?? "dag",
        km: d.km,
        kategori: d.kategori,
        belop: d.belop,
        verksted: d.verksted,
        notat: d.notat,
        kilde: d.kilde ?? null,
        kwh: d.kwh ?? null,
        orePerKwh: d.orePerKwh ?? null,
        ladested: d.ladested ?? null,
        reparasjonstype: d.reparasjonstype ?? null,
        gjentakendePostId: d.gjentakendePostId ?? null,
        gjentakendePeriode: d.gjentakendePeriode ?? null,
        opprettet: new Date(d.opprettet),
      })
      .returning();
    await synkKmFraOppforing(tx, ny!);
    if (s.vedleggIder.length) {
      await tx
        .update(attachment)
        .set({ entryId: ny!.id })
        .where(and(inArray(attachment.id, s.vedleggIder), eq(attachment.vehicleId, s.vehicleId), isNull(attachment.entryId)));
    }
    await tx.delete(slettetOppforing).where(eq(slettetOppforing.id, s.id));
    return ny!;
  });
  return e;
}

export async function nyligSlettet(vehicleId: number) {
  await ryddSlettede();
  return db.select().from(slettetOppforing).where(eq(slettetOppforing.vehicleId, vehicleId)).orderBy(desc(slettetOppforing.slettet));
}

// --- Biler: endring og salg ---

export interface EndringBil {
  regnr?: string;
  merke?: string;
  modell?: string;
  aarsmodell?: number | null;
  drivstofftype?: string | null;
  kjopsdato?: string | null;
  kjopspris?: number | null; // øre, uten omregistreringsavgift
  omregistreringsavgift?: number | null; // øre
  /** Avgiften ligger også som oppføring, og skal ikke telles to ganger */
  omregistreringFortSomUtgift?: boolean;
  startKm?: number | null;
  startKmAnslag?: boolean;
  salgsdato?: string | null;
  /** solgt eller vraket; settes automatisk til "solgt" når salgsdato settes uten avslutning */
  avslutning?: Avslutning | null;
  salgspris?: number | null; // øre (vrakpant ved vraking)
  sluttKm?: number | null;
  sluttKmAnslag?: boolean;
  notat?: string | null;
  selger?: string | null;
  kjoper?: string | null;
  bruktimportert?: boolean | null;
  tilbehor?: string | null;
  serviceavtale?: string | null;
  tidligereSkader?: string | null;
  euFrist?: string | null;
  // Visning
  kallenavn?: string | null;
  vin?: string | null;
  /** Fokuspunkt for hovedbildet, 0–100 prosent */
  hovedbildeFokusX?: number;
  hovedbildeFokusY?: number;
  farge?: string | null; // id fra BILFARGER
  /** Bare én bil per eier er aktiv; de andre nullstilles. Solgte/vrakede biler kan ikke være aktive. */
  erAktivBil?: boolean;
  /** Slås sammen med eksisterende (hvilke felt som kom fra SVV eller er overstyrt manuelt) */
  feltKilder?: Record<string, { kilde: "svv" | "manuell"; tidspunkt: string }>;
}

/** Felles validering for en bil slik den blir etter endring. */
export function validerBil(b: {
  kjopsdato: string | null;
  startKm: number | null;
  salgsdato: string | null;
  salgspris: number | null;
  sluttKm: number | null;
  kjopspris: number | null;
  omregistreringsavgift?: number | null;
}) {
  if (b.kjopsdato) sjekkDato(b.kjopsdato, "Kjøpsdato");
  if (b.salgsdato) sjekkDato(b.salgsdato, "Salgsdato");
  if (b.kjopsdato && b.salgsdato && b.salgsdato < b.kjopsdato) throw new Valideringsfeil("Salgsdato kan ikke være før kjøpsdato.");
  if (!b.salgsdato && (b.salgspris != null || b.sluttKm != null)) throw new Valideringsfeil("Salgspris og km ved salg krever salgsdato.");
  if (b.startKm != null && b.sluttKm != null && b.sluttKm < b.startKm) throw new Valideringsfeil("Km ved salg kan ikke være lavere enn km ved kjøp.");
  for (const [v, l] of [[b.kjopspris, "Kjøpspris"], [b.omregistreringsavgift, "Omregistreringsavgift"], [b.salgspris, "Salgspris"]] as const) {
    if (v != null && v < 0) throw new Valideringsfeil(`${l} kan ikke være negativ.`);
  }
}

/**
 * Km ved kjøp og salg ble tidligere også lagret som manuelle avlesninger. Rettes tallet eller datoen på bilen,
 * fjernes den gamle kopien, så det ikke blir stående to ulike verdier. Angres salget, beholdes km som manuell avlesning.
 */
async function ryddKmKopier(tx: Pick<typeof db, "insert" | "delete">, gammel: Vehicle, ny: Vehicle) {
  const etter = bilavlesninger(ny);
  for (const f of bilavlesninger(gammel)) {
    if (etter.some((n) => n.dato === f.dato && n.km === f.km)) continue;
    await tx
      .delete(odometerReading)
      .where(and(eq(odometerReading.vehicleId, ny.id), eq(odometerReading.dato, f.dato), eq(odometerReading.km, f.km), eq(odometerReading.kilde, "manuell")));
    if (f.kilde !== "kjop" && !ny.salgsdato && !f.anslag) {
      await tx.insert(odometerReading).values({ vehicleId: ny.id, dato: f.dato, km: f.km, kilde: "manuell" });
    }
  }
}

/** Endrer felter på en bil (felter som utelates beholdes). */
export async function endreBil(userId: number, vehicleId: number, e: EndringBil): Promise<Vehicle> {
  const gammel = await skrivbarBil(userId, vehicleId);
  const data: Partial<typeof vehicle.$inferInsert> = {};
  for (const [k, v] of Object.entries(e)) if (v !== undefined) (data as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() || null : v;
  if (e.regnr !== undefined) {
    const r = normaliserRegnr(e.regnr);
    if (!erGyldigRegnr(r)) throw new Valideringsfeil("Registreringsnummer må være 2–7 bokstaver og tall.");
    data.regnr = r;
  }
  if (data.merke === null || data.modell === null) throw new Valideringsfeil("Merke og modell kan ikke være tomme.");
  // Eldre biler kan ha kortere nummer. Kommer det fra SVV, eller er det uendret, skal det ikke stoppe lagringen.
  const vinKilde = (e.feltKilder?.vin ?? gammel.feltKilder.vin)?.kilde;
  const nyttEgetVin = vinKilde !== "svv" && e.vin?.trim().toUpperCase() !== gammel.vin?.toUpperCase();
  if (nyttEgetVin && e.vin?.trim() && !/^[A-HJ-NPR-Z0-9]{11,17}$/i.test(e.vin.trim())) throw new Valideringsfeil("Understellsnummer (VIN) er normalt 17 tegn med bokstaver og tall (ikke I, O, Q).");
  if (typeof data.vin === "string") data.vin = data.vin.toUpperCase();
  for (const [v, l] of [[e.hovedbildeFokusX, "X"], [e.hovedbildeFokusY, "Y"]] as const) if (v !== undefined && !(Number.isInteger(v) && v >= 0 && v <= 100)) throw new Valideringsfeil(`Bildets fokuspunkt ${l} må være 0–100.`);
  if (e.farge != null && !BILFARGER.some((f) => f.id === e.farge)) throw new Valideringsfeil("Ukjent bilfarge. Velg en av de seks.");
  if (e.euFrist) sjekkDato(e.euFrist, "EU-frist");
  if (e.feltKilder) data.feltKilder = { ...gammel.feltKilder, ...e.feltKilder };
  // Avslutning følger sluttdatoen
  const nySluttdato = data.salgsdato !== undefined ? data.salgsdato : gammel.salgsdato;
  if (!nySluttdato) data.avslutning = null;
  else if ((data.avslutning ?? gammel.avslutning) == null) data.avslutning = "solgt";
  // Et nytt km-tall er ikke lenger det gamle anslaget, med mindre det sies fra om det
  if (data.startKm !== undefined && data.startKm !== gammel.startKm) data.startKmAnslag = e.startKmAnslag ?? false;
  if (data.sluttKm !== undefined && data.sluttKm !== gammel.sluttKm) data.sluttKmAnslag = e.sluttKmAnslag ?? false;
  validerBil({ ...gammel, ...data } as Vehicle);
  if (nySluttdato) data.erAktivBil = false;
  else if (e.erAktivBil === true) data.erAktivBil = true;
  return db.transaction(async (tx) => {
    if (data.erAktivBil === true) {
      // Bare én aktiv bil per eier
      await tx.execute(sql`update vehicle set er_aktiv_bil = false where id <> ${vehicleId} and id in (select vehicle_id from vehicle_member where user_id = ${userId} and rolle = 'eier')`);
    }
    const [b] = await tx.update(vehicle).set(data).where(eq(vehicle.id, vehicleId)).returning();
    await ryddKmKopier(tx, gammel, b!);
    return b!;
  });
}

/**
 * Avslutter eierskapet: salg eller vraking. Dato, pris (vrakpant ved vraking) og km ved slutt.
 * Km ved slutt leses fra bilen og vises som avlesning av seg selv.
 */
export async function selgBil(
  userId: number,
  vehicleId: number,
  s: { dato: string; pris: number | null; km: number | null; kmAnslag?: boolean; avslutning?: Avslutning },
): Promise<Vehicle> {
  return endreBil(userId, vehicleId, {
    salgsdato: s.dato,
    avslutning: s.avslutning ?? "solgt",
    salgspris: s.pris,
    sluttKm: s.km,
    sluttKmAnslag: !!s.kmAnslag,
  });
}


// --- Slett bil (myk) ---

export const SLETTET_BIL_DAGER = 30;

/** Skjuler bilen i 30 dager. Alle oppføringer, avlesninger og dokumenter beholdes og kommer tilbake ved gjenoppretting. Bare eier. */
export async function slettBilMyk(userId: number, vehicleId: number): Promise<Vehicle> {
  await krevBil(userId, vehicleId, "eier");
  const [b] = await db.update(vehicle).set({ slettet: new Date(), erAktivBil: false }).where(eq(vehicle.id, vehicleId)).returning();
  return b!;
}

/** Biler brukeren har slettet de siste 30 dagene (der brukeren er eier). */
export async function slettedeBiler(userId: number) {
  return db
    .select({ id: vehicle.id, regnr: vehicle.regnr, merke: vehicle.merke, modell: vehicle.modell, slettet: vehicle.slettet })
    .from(vehicle)
    .innerJoin(vehicleMember, and(eq(vehicleMember.vehicleId, vehicle.id), eq(vehicleMember.userId, userId), eq(vehicleMember.rolle, "eier")))
    .where(and(sql`${vehicle.slettet} is not null`, sql`${vehicle.slettet} > now() - make_interval(days => ${SLETTET_BIL_DAGER})`))
    .orderBy(desc(vehicle.slettet));
}

export async function gjenopprettBil(userId: number, vehicleId: number): Promise<Vehicle> {
  const funnet = (await slettedeBiler(userId)).find((b) => b.id === vehicleId);
  if (!funnet) throw new Valideringsfeil("Fant ikke en slettet bil med den id-en (den kan være eldre enn 30 dager).");
  const [b] = await db.update(vehicle).set({ slettet: null }).where(eq(vehicle.id, vehicleId)).returning();
  return b!;
}
