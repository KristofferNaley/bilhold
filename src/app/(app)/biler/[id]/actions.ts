"use server";
/** Små handlinger på bilsiden: vedlegg, hovedbilde, verdivurderinger, km-avlesninger og påminnelser. */
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { attachment, odometerReading, reminder, valuation, vehicle } from "@/db/schema";
import { krevBruker } from "@/lib/auth";
import { krevBil } from "@/lib/tilgang";
import { oppdaterDokument, sjekkDokumenttype, sjekkMeta, synkEtterSletting } from "@/lib/dokumenter";
import { registrerKm, registrerPaaminnelse, registrerVerdivurdering } from "@/lib/tjenester";
import * as s from "@/lib/skjema";
import { OpplastingsFeil, slettFilerFraDisk } from "@/lib/uploads";
import type { SkjemaState } from "@/components/Skjema";

const oppdater = (vehicleId: number) => {
  revalidatePath(`/biler/${vehicleId}`);
  revalidatePath("/");
  revalidatePath("/sammenligning");
};

/** Innlogget bruker + bil fra skjemaet, med skrivetilgang. */
async function skrivbar(f: FormData): Promise<{ userId: number; vehicleId: number }> {
  const bruker = await krevBruker();
  const id = s.id(f, "vehicle_id");
  if (!id) throw new s.Valideringsfeil("Ukjent bil.");
  await krevBil(bruker.id, id, "skriv");
  return { userId: bruker.id, vehicleId: id };
}

function feil(e: unknown): SkjemaState {
  if (e instanceof s.Valideringsfeil || e instanceof OpplastingsFeil) return { feil: e.message };
  throw e;
}

/** For handlinger uten tilbakemelding: tilgangsfeil gir bare ingen endring. */
async function stille(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    if (!(e instanceof s.Valideringsfeil)) throw e;
  }
}

// --- Vedlegg og hovedbilde (opplasting skjer i /api/opplasting) ---

export async function settHovedbilde(f: FormData): Promise<void> {
  await stille(async () => {
    const { vehicleId } = await skrivbar(f);
    const aid = s.id(f, "attachment_id");
    if (!aid) return;
    const [a] = await db.select().from(attachment).where(and(eq(attachment.id, aid), eq(attachment.vehicleId, vehicleId)));
    if (!a || a.type !== "bilde") return;
    await db.update(vehicle).set({ hovedbildeId: a.id }).where(eq(vehicle.id, vehicleId));
    oppdater(vehicleId);
  });
}

export async function fjernHovedbilde(f: FormData): Promise<void> {
  await stille(async () => {
    const { vehicleId } = await skrivbar(f);
    await db.update(vehicle).set({ hovedbildeId: null }).where(eq(vehicle.id, vehicleId));
    oppdater(vehicleId);
  });
}

export async function slettVedlegg(f: FormData): Promise<void> {
  await stille(async () => {
    const { vehicleId } = await skrivbar(f);
    const aid = s.id(f, "attachment_id");
    if (!aid) return;
    const [a] = await db.select().from(attachment).where(and(eq(attachment.id, aid), eq(attachment.vehicleId, vehicleId)));
    if (!a) return;
    await db.delete(attachment).where(eq(attachment.id, a.id)); // hovedbilde_id settes til null av FK
    await synkEtterSletting(a);
    await slettFilerFraDisk(a);
    oppdater(vehicleId);
    if (a.entryId) revalidatePath(`/oppforing/${a.entryId}/rediger`);
  });
}

// --- Verdivurderinger ---

export async function lagreVerdivurdering(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  try {
    const { userId, vehicleId } = await skrivbar(f);
    await registrerVerdivurdering(
      userId,
      vehicleId,
      s.paakrevdDato(f, "dato", "Dato"),
      s.paakrevdBelop(f, "verdi", "Estimert verdi"),
      s.tekst(f, "kilde"),
    );
    oppdater(vehicleId);
    return { ok: "Verdivurdering lagret." };
  } catch (e) {
    return feil(e);
  }
}

export async function slettVerdivurdering(f: FormData): Promise<void> {
  await stille(async () => {
    const { vehicleId } = await skrivbar(f);
    const id = s.id(f);
    if (id) await db.delete(valuation).where(and(eq(valuation.id, id), eq(valuation.vehicleId, vehicleId)));
    oppdater(vehicleId);
  });
}

// --- Km-avlesninger ---

export async function lagreKmAvlesning(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  try {
    const { userId, vehicleId } = await skrivbar(f);
    const km = s.kmVerdi(f, "km", "Km-stand");
    if (km == null) throw new s.Valideringsfeil("Km-stand må fylles ut.");
    await registrerKm(userId, vehicleId, s.paakrevdDato(f, "dato", "Dato"), km);
    oppdater(vehicleId);
    return { ok: "Km-stand lagret." };
  } catch (e) {
    return feil(e);
  }
}

/** Bare manuelle avlesninger kan slettes her; de fra oppføringer følger oppføringen. */
export async function slettKmAvlesning(f: FormData): Promise<void> {
  await stille(async () => {
    const { vehicleId } = await skrivbar(f);
    const id = s.id(f);
    if (id) {
      await db
        .delete(odometerReading)
        .where(and(eq(odometerReading.id, id), eq(odometerReading.vehicleId, vehicleId), eq(odometerReading.kilde, "manuell")));
    }
    oppdater(vehicleId);
  });
}

// --- Påminnelser ---

export async function lagrePaaminnelse(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  try {
    const { userId, vehicleId } = await skrivbar(f);
    await registrerPaaminnelse(
      userId,
      {
        vehicleId,
        type: s.paakrevdTekst(f, "type", "Type"),
        intervallKm: s.kmVerdi(f, "intervall_km", "Intervall km"),
        intervallMnd: s.heltall(f, "intervall_mnd", "Intervall måneder", 1, 240),
        sistUtfortDato: s.dato(f, "sist_utfort_dato", "Sist utført"),
        sistUtfortKm: s.kmVerdi(f, "sist_utfort_km", "Km sist utført"),
      },
      s.id(f) ?? undefined,
    );
    oppdater(vehicleId);
    return { ok: "Påminnelse lagret." };
  } catch (e) {
    return feil(e);
  }
}

export async function settPaaminnelseAktiv(f: FormData): Promise<void> {
  await stille(async () => {
    const { vehicleId } = await skrivbar(f);
    const id = s.id(f);
    if (id) {
      await db.update(reminder).set({ aktiv: f.get("aktiv") === "1" }).where(and(eq(reminder.id, id), eq(reminder.vehicleId, vehicleId)));
    }
    oppdater(vehicleId);
  });
}

export async function slettPaaminnelse(f: FormData): Promise<void> {
  await stille(async () => {
    const { vehicleId } = await skrivbar(f);
    const id = s.id(f);
    if (id) await db.delete(reminder).where(and(eq(reminder.id, id), eq(reminder.vehicleId, vehicleId)));
    oppdater(vehicleId);
  });
}

export async function lagreDokumentAction(f: FormData): Promise<{ feil?: string }> {
  const bruker = await krevBruker();
  const aid = s.id(f, "attachment_id");
  if (!aid) return { feil: "Ukjent dokument." };
  try {
    const rad = await oppdaterDokument(bruker.id, aid, {
      ...sjekkMeta({ tittel: f.get("tittel"), dokumentDato: f.get("dokument_dato"), km: f.get("km"), leverandor: f.get("leverandor") }),
      dokumenttype: sjekkDokumenttype(f.get("dokumenttype")),
    });
    oppdater(rad.vehicleId);
    revalidatePath("/dokumenter");
    return {};
  } catch (e) {
    if (e instanceof s.Valideringsfeil) return { feil: e.message };
    throw e;
  }
}
