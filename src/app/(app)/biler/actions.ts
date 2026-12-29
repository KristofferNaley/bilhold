"use server";
import { rm } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { attachment, vehicle, type Vehicle } from "@/db/schema";
import { endreBil, opprettBil, vinFraSvv, type EndringBil } from "@/lib/tjenester";
import { krevBruker } from "@/lib/auth";
import { finnBil } from "@/lib/tilgang";
import * as s from "@/lib/skjema";
import { slaaOppRegnr } from "@/lib/svv/client";
import { feilmelding } from "@/lib/svv/errors";
import { normaliserRegnr } from "@/lib/svv/extract";
import { UPLOAD_DIR } from "@/lib/uploads";
import type { SkjemaState } from "@/components/Skjema";

/** Leser bilskjemaet. Kjøpsopplysninger er valgfrie (eldre biler); validering skjer i tjenestelaget. */
function lesBil(f: FormData): EndringBil & { regnr: string; merke: string; modell: string } {
  const solgt = f.get("solgt") === "1";
  const bool = (n: string) => f.get(n) === "1";
  const bruktimport = f.get("bruktimportert");
  return {
    regnr: s.paakrevdTekst(f, "regnr", "Registreringsnummer"),
    merke: s.paakrevdTekst(f, "merke", "Merke"),
    modell: s.paakrevdTekst(f, "modell", "Modell"),
    aarsmodell: s.heltall(f, "aarsmodell", "Årsmodell", 1886, 2100),
    drivstofftype: s.tekst(f, "drivstofftype"),
    kjopsdato: s.dato(f, "kjopsdato", "Kjøpsdato"),
    kjopspris: s.belop(f, "kjopspris", "Kjøpspris"),
    omregistreringsavgift: s.belop(f, "omregistreringsavgift", "Omregistreringsavgift"),
    startKm: s.kmVerdi(f, "start_km", "Km ved kjøp"),
    startKmAnslag: bool("start_km_anslag"),
    salgsdato: solgt ? s.paakrevdDato(f, "salgsdato", "Sluttdato") : null,
    avslutning: solgt ? (f.get("avslutning") === "vraket" ? "vraket" : "solgt") : null,
    salgspris: solgt ? s.belop(f, "salgspris", "Salgspris") : null,
    sluttKm: solgt ? s.kmVerdi(f, "slutt_km", "Km ved salg") : null,
    sluttKmAnslag: solgt && bool("slutt_km_anslag"),
    notat: s.tekst(f, "notat"),
    selger: s.tekst(f, "selger"),
    kjoper: s.tekst(f, "kjoper"),
    bruktimportert: bruktimport === "ja" ? true : bruktimport === "nei" ? false : null,
    tilbehor: s.tekst(f, "tilbehor"),
    serviceavtale: s.tekst(f, "serviceavtale"),
    tidligereSkader: s.tekst(f, "tidligere_skader"),
  };
}

/** SVV-felt som lagres ved siden av manuelle felt. Overskriver aldri merke/modell osv. */
async function svvFelter(bil: Vehicle) {
  const r = await slaaOppRegnr(bil.regnr);
  if (!r.ok) return { feil: feilmelding(r.feil) } as const;
  return {
    felter: {
      svvSnapshot: r.snapshot,
      svvHentet: new Date(),
      euFrist: r.uttrekk.euFrist,
      euSistGodkjent: r.uttrekk.euSistGodkjent,
      ...vinFraSvv(bil, r.uttrekk.understellsnummer),
      svvStatus: r.uttrekk.registreringsstatus,
      svvAvregistrert: r.uttrekk.avregistrertDato,
    },
  } as const;
}

export async function lagreBil(_prev: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  const vehicleId = s.id(f);
  let nyId: number;
  try {
    const data = lesBil(f);
    if (vehicleId) {
      nyId = (await endreBil(bruker.id, vehicleId, data)).id;
    } else {
      // Ble feltene hentet fra SVV i skjemaet, lagres hele svaret (nytt oppslag). Avvik er allerede sett av brukeren.
      const fraSvv = f.get("svv") === normaliserRegnr(data.regnr);
      nyId = (await opprettBil(bruker.id, { ...data, hentFraSvv: fraSvv, godtaAvvik: true })).bil.id;
    }
  } catch (e) {
    if (e instanceof s.Valideringsfeil) return { feil: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(`/biler/${nyId}`);
}

export async function oppdaterFraSvv(_prev: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  const vehicleId = s.id(f);
  if (!vehicleId) return { feil: "Ukjent bil." };
  const t = await finnBil(bruker.id, vehicleId, "skriv");
  if (!t) return { feil: "Ukjent bil." };
  const bil = t.bil;
  const svv = await svvFelter(bil);
  if ("feil" in svv) return { feil: svv.feil };
  await db.update(vehicle).set(svv.felter).where(eq(vehicle.id, vehicleId));
  revalidatePath("/", "layout");
  return { ok: "Oppdatert fra Statens vegvesen." };
}

export async function slettBil(f: FormData): Promise<void> {
  const bruker = await krevBruker();
  const vehicleId = s.id(f);
  if (!vehicleId) return;
  // Bare eieren kan slette (når deling kommer: redigerer/leser kan ikke)
  if (!(await finnBil(bruker.id, vehicleId, "eier"))) return;
  await db.transaction(async (tx) => {
    // hovedbilde_id peker på attachment; nullstill først så cascade går greit
    await tx.update(vehicle).set({ hovedbildeId: null }).where(eq(vehicle.id, vehicleId));
    await tx.delete(attachment).where(eq(attachment.vehicleId, vehicleId));
    await tx.delete(vehicle).where(eq(vehicle.id, vehicleId));
  });
  // vehicleId er validert som positivt heltall, så stien er alltid UPLOAD_DIR/<tall>
  await rm(path.join(UPLOAD_DIR, String(vehicleId)), { recursive: true, force: true });
  revalidatePath("/", "layout");
  redirect("/");
}
