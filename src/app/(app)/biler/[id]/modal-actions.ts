"use server";
/** Lagring og sletting fra «Rediger bil»-modalen. All forretningslogikk ligger i tjenestelaget. */
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { odometerReading } from "@/db/schema";
import { krevBruker } from "@/lib/auth";
import { BETALINGSFREKVENSER, BILFARGER } from "@/lib/kategorier";
import { endreBil, slettBilMyk, type EndringBil } from "@/lib/tjenester";
import { settForsikringSomFastKostnad } from "@/lib/okonomi-tjenester";
import * as s from "@/lib/skjema";
import type { SkjemaState } from "@/components/Skjema";

const SVV_FELT = ["regnr", "merke", "modell", "aarsmodell", "drivstofftype", "eu_frist"] as const;

function lesFeltKilder(f: FormData): NonNullable<EndringBil["feltKilder"]> {
  const rå = s.tekst(f, "felt_kilder");
  if (!rå) return {};
  try {
    const j = JSON.parse(rå) as Record<string, { kilde?: unknown; tidspunkt?: unknown }>;
    const ut: NonNullable<EndringBil["feltKilder"]> = {};
    for (const k of SVV_FELT) {
      const v = j[k];
      if (v && (v.kilde === "svv" || v.kilde === "manuell") && typeof v.tidspunkt === "string" && !Number.isNaN(Date.parse(v.tidspunkt))) {
        ut[k] = { kilde: v.kilde, tidspunkt: new Date(v.tidspunkt).toISOString() };
      }
    }
    return ut;
  } catch {
    return {};
  }
}

export async function lagreBilModal(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  try {
    const vehicleId = s.id(f);
    if (!vehicleId) throw new s.Valideringsfeil("Ukjent bil.");

    const status = f.get("status") === "solgt" ? "solgt" : f.get("status") === "vraket" ? "vraket" : "aktiv";
    const salgsdato = status === "aktiv" ? null : s.dato(f, "salgsdato", status === "solgt" ? "Salgsdato" : "Vrakdato");
    const sluttKm = status === "aktiv" ? null : s.kmVerdi(f, "slutt_km", status === "solgt" ? "Km ved salg" : "Km ved vraking");
    const salgspris = status === "aktiv" ? null : s.belop(f, "salgspris", status === "solgt" ? "Salgspris" : "Vrakpant");
    if (status !== "aktiv") {
      if (!salgsdato) throw new s.Valideringsfeil(status === "solgt" ? "Salgsdato må fylles ut." : "Vrakdato må fylles ut.");
      if (status === "solgt" && salgspris == null) throw new s.Valideringsfeil("Salgspris må fylles ut.");
    }

    const grenseValg = s.tekst(f, "km_grense_valg");
    const kmGrense = grenseValg === "egen" ? s.kmVerdi(f, "km_grense_egen", "Km-grense") : grenseValg ? Number(grenseValg) : null;
    const betaling = s.tekst(f, "betaling");
    if (betaling && !(BETALINGSFREKVENSER as readonly string[]).includes(betaling)) throw new s.Valideringsfeil("Ugyldig betalingsfrekvens.");
    const farge = s.tekst(f, "farge");
    if (farge && !BILFARGER.some((x) => x.id === farge)) throw new s.Valideringsfeil("Ugyldig farge.");
    const premie = s.belop(f, "premie", "Premie");
    const fornyelse = s.dato(f, "fornyelse", "Fornyelsesdato");
    const fastKostnad = f.get("fast_kostnad") === "1";
    if (fastKostnad && (!premie || !betaling || !fornyelse)) {
      throw new s.Valideringsfeil("For å legge premien inn som fast kostnad må premie, betalingsfrekvens og fornyelsesdato være fylt ut.");
    }

    const data: EndringBil = {
      regnr: s.paakrevdTekst(f, "regnr", "Registreringsnummer"),
      merke: s.paakrevdTekst(f, "merke", "Merke"),
      modell: s.paakrevdTekst(f, "modell", "Modell"),
      aarsmodell: s.heltall(f, "aarsmodell", "Årsmodell", 1886, 2100),
      drivstofftype: s.tekst(f, "drivstofftype"),
      kallenavn: s.tekst(f, "kallenavn"),
      vin: s.tekst(f, "vin"),
      hovedbildeFokusX: s.heltall(f, "fokus_x", "Fokus X", 0, 100) ?? undefined,
      hovedbildeFokusY: s.heltall(f, "fokus_y", "Fokus Y", 0, 100) ?? undefined,
      euFrist: s.dato(f, "eu_frist", "EU-frist"),
      feltKilder: lesFeltKilder(f),
      kjopsdato: s.dato(f, "kjopsdato", "Kjøpsdato"),
      kjopspris: s.belop(f, "kjopspris", "Kjøpspris"),
      startKm: s.kmVerdi(f, "start_km", "Km ved kjøp"),
      selger: s.tekst(f, "selger"),
      salgsdato,
      avslutning: status === "aktiv" ? null : status,
      salgspris,
      sluttKm,
      forsikringsselskap: s.tekst(f, "selskap"),
      forsikringspremie: premie,
      forsikringKmGrense: kmGrense,
      forsikringStartKm: s.kmVerdi(f, "forsikring_start_km", "Km ved start av avtalen"),
      forsikringEgenandel: s.belop(f, "egenandel", "Egenandel"),
      forsikringFornyelse: fornyelse,
      forsikringBetaling: (betaling as EndringBil["forsikringBetaling"]) ?? null,
      farge,
      erAktivBil: status === "aktiv" && f.get("er_aktiv") === "1",
    };
    await endreBil(bruker.id, vehicleId, data);

    // Km ved salg/vraking blir også en avlesning (som sell_car/scrap_car), uten å lage duplikater
    if (status !== "aktiv" && salgsdato && sluttKm != null) {
      const [fins] = await db
        .select({ id: odometerReading.id })
        .from(odometerReading)
        .where(and(eq(odometerReading.vehicleId, vehicleId), eq(odometerReading.dato, salgsdato), eq(odometerReading.km, sluttKm)));
      if (!fins) await db.insert(odometerReading).values({ vehicleId, dato: salgsdato, km: sluttKm, kilde: "manuell" });
    }

    let melding = "Endringene er lagret.";
    if (fastKostnad) {
      const r = await settForsikringSomFastKostnad(bruker.id, vehicleId);
      melding = r.ny ? "Lagret. Premien er lagt inn som fast kostnad." : "Lagret. Den faste kostnaden for forsikringen er oppdatert.";
    }
    revalidatePath("/", "layout");
    return { ok: melding };
  } catch (e) {
    if (e instanceof s.Valideringsfeil) return { feil: e.message };
    throw e;
  }
}

/** «Slett bil»: skjuler bilen i 30 dager. Alt (oppføringer, avlesninger, dokumenter) beholdes og kan gjenopprettes. */
export async function slettBilModal(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  try {
    const vehicleId = s.id(f);
    if (!vehicleId) throw new s.Valideringsfeil("Ukjent bil.");
    await slettBilMyk(bruker.id, vehicleId);
    revalidatePath("/", "layout");
    return { ok: "Bilen er slettet. Den kan gjenopprettes i 30 dager under Min konto." };
  } catch (e) {
    if (e instanceof s.Valideringsfeil) return { feil: e.message };
    throw e;
  }
}

/** «Selg bil» / «Vrak bil»: bare det som trengs for å avslutte eierskapet. Bilen flyttes til Tidligere biler. */
export async function avsluttBil(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  try {
    const vehicleId = s.id(f);
    if (!vehicleId) throw new s.Valideringsfeil("Ukjent bil.");
    const type = f.get("type") === "vraket" ? "vraket" : "solgt";
    const salgsdato = s.dato(f, "dato", type === "solgt" ? "Salgsdato" : "Vrakdato");
    const sluttKm = s.kmVerdi(f, "km", type === "solgt" ? "Km ved salg" : "Km ved vraking");
    const salgspris = s.belop(f, "pris", type === "solgt" ? "Salgspris" : "Vrakpant");
    if (!salgsdato) throw new s.Valideringsfeil(type === "solgt" ? "Salgsdato må fylles ut." : "Vrakdato må fylles ut.");
    if (type === "solgt" && salgspris == null) throw new s.Valideringsfeil("Salgspris må fylles ut.");
    await endreBil(bruker.id, vehicleId, { salgsdato, avslutning: type, salgspris, sluttKm, kjoper: type === "solgt" ? s.tekst(f, "kjoper") : undefined });
    if (sluttKm != null) {
      const [fins] = await db
        .select({ id: odometerReading.id })
        .from(odometerReading)
        .where(and(eq(odometerReading.vehicleId, vehicleId), eq(odometerReading.dato, salgsdato), eq(odometerReading.km, sluttKm)));
      if (!fins) await db.insert(odometerReading).values({ vehicleId, dato: salgsdato, km: sluttKm, kilde: "manuell" });
    }
    revalidatePath("/", "layout");
    return { ok: type === "solgt" ? "Bilen er markert som solgt." : "Bilen er markert som vraket." };
  } catch (e) {
    if (e instanceof s.Valideringsfeil) return { feil: e.message };
    throw e;
  }
}

/** «Angre salg/vraking»: gjør bilen aktiv i garasjen igjen. Salgsopplysningene tømmes; km-avlesningen ved salg beholdes. */
export async function angreAvslutning(f: FormData): Promise<void> {
  const bruker = await krevBruker();
  const vehicleId = s.id(f);
  if (!vehicleId) return;
  await endreBil(bruker.id, vehicleId, { salgsdato: null, avslutning: null, salgspris: null, sluttKm: null });
  revalidatePath("/", "layout");
}
