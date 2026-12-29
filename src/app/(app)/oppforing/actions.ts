"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DATO_PRESISJONER, KATEGORIER, type DatoPresisjon, type Kategori } from "@/db/schema";
import { REPARASJONSTYPER, type Reparasjonstype } from "@/lib/kategorier";
import { krevBruker } from "@/lib/auth";
import { endreOppforing, gjenopprettOppforing, registrerOppforing, slettOppforingMyk } from "@/lib/tjenester";
import * as s from "@/lib/skjema";
import type { SkjemaState } from "@/components/Skjema";

/**
 * Lagrer en oppføring (ny eller endret). Filer sendes ikke hit: klienten laster dem opp etterpå
 * via /api/opplasting, fordi Cloudflare blokkerer binærdata i server actions.
 */
export async function lagreOppforing(_prev: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  const entryId = s.id(f);
  let e;
  try {
    const kategori = s.tekst(f, "kategori");
    if (!kategori || !(KATEGORIER as readonly string[]).includes(kategori)) throw new s.Valideringsfeil("Velg kategori.");
    const p = s.tekst(f, "dato_presisjon") ?? "dag";
    if (!(DATO_PRESISJONER as readonly string[]).includes(p)) throw new s.Valideringsfeil("Ugyldig datopresisjon.");
    const presisjon = p as DatoPresisjon;
    const type = kategori === "reparasjon" ? s.tekst(f, "reparasjonstype") : null;
    if (type && !(REPARASJONSTYPER as readonly string[]).includes(type)) throw new s.Valideringsfeil("Ugyldig reparasjonstype.");
    const data = {
      dato: presisjon === "eierperiode" ? (s.dato(f, "dato", "Dato") ?? "") : s.paakrevdDato(f, "dato", "Dato"),
      datoPresisjon: presisjon,
      km: s.kmVerdi(f, "km", "Km-stand"),
      kategori: kategori as Kategori,
      belop: s.paakrevdBelop(f, "belop", "Beløp"),
      verksted: s.tekst(f, "verksted"),
      notat: s.tekst(f, "notat"),
      kilde: s.tekst(f, "kilde"),
      reparasjonstype: type as Reparasjonstype | null,
    };
    const utfort = f.getAll("utfort").map((v) => s.id(String(v))).filter((x): x is number => x != null);
    if (entryId) {
      e = await endreOppforing(bruker.id, entryId, data);
    } else {
      const vid = s.id(f, "vehicle_id");
      if (!vid) throw new s.Valideringsfeil("Velg bil.");
      // Samme regler som MCP-verktøyet (km-synk, påminnelser, presisjon)
      e = (await registrerOppforing({ ...data, userId: bruker.id, vehicleId: vid, markerUtfort: utfort })).entry;
    }
  } catch (err) {
    if (err instanceof s.Valideringsfeil) return { feil: err.message };
    throw err;
  }
  revalidatePath("/", "layout");
  return { ok: "Lagret.", data: { entryId: e.id, vehicleId: e.vehicleId } };
}

/** Sletter oppføringen. Den kan gjenopprettes i 30 dager, og vedleggene blir liggende på bilen. */
export async function slettOppforingAction(f: FormData): Promise<void> {
  const bruker = await krevBruker();
  const entryId = s.id(f);
  if (!entryId) return;
  let vehicleId: number;
  try {
    vehicleId = (await slettOppforingMyk(bruker.id, entryId)).bil.id;
  } catch (e) {
    if (e instanceof s.Valideringsfeil) return;
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(`/biler/${vehicleId}`);
}

export async function gjenopprettAction(f: FormData): Promise<void> {
  const bruker = await krevBruker();
  const id = s.id(f);
  if (!id) return;
  try {
    const e = await gjenopprettOppforing(bruker.id, id);
    revalidatePath("/", "layout");
    revalidatePath(`/biler/${e.vehicleId}`);
  } catch (e) {
    if (!(e instanceof s.Valideringsfeil)) throw e;
  }
}
