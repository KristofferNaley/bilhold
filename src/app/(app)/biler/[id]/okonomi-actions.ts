"use server";
/** Budsjett, lading og gjentakende poster på bilsiden og Kostnader. Logikken ligger i tjenestelaget. */
import { revalidatePath } from "next/cache";
import { krevBruker } from "@/lib/auth";
import { KATEGORIER, LADESTEDER, type Ladested } from "@/lib/kategorier";
import { endrePost, opprettPost, registrerLading, settBudsjett, slettPost, type BudsjettType } from "@/lib/okonomi-tjenester";
import * as s from "@/lib/skjema";
import type { SkjemaState } from "@/components/Skjema";

const oppdater = (vehicleId: number) => {
  revalidatePath(`/biler/${vehicleId}`);
  revalidatePath("/", "layout");
};

function feil(e: unknown): SkjemaState {
  if (e instanceof s.Valideringsfeil) return { feil: e.message };
  throw e;
}

function bilId(f: FormData): number {
  const id = s.id(f, "vehicle_id");
  if (!id) throw new s.Valideringsfeil("Ukjent bil.");
  return id;
}

export async function lagreBudsjett(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  try {
    const id = bilId(f);
    const type = (s.tekst(f, "type") ?? "samlet") as "samlet" | "hendelse" | "lopende";
    if (!["samlet", "hendelse", "lopende"].includes(type)) throw new s.Valideringsfeil("Ugyldig type.");
    const aar = s.heltall(f, "aar", "År", 2000, 2100);
    if (!aar) throw new s.Valideringsfeil("År må fylles ut.");
    const belop = s.paakrevdBelop(f, "belop", "Budsjett");
    await settBudsjett(bruker.id, id, aar, (type === "samlet" ? null : type) as BudsjettType, belop);
    oppdater(id);
    return { ok: "Budsjettet er lagret." };
  } catch (e) {
    return feil(e);
  }
}

export async function fjernBudsjett(f: FormData): Promise<void> {
  const bruker = await krevBruker();
  try {
    const id = bilId(f);
    const t = s.tekst(f, "type");
    await settBudsjett(bruker.id, id, Number(f.get("aar")), t === "hendelse" || t === "lopende" ? t : null, null);
    oppdater(id);
  } catch (e) {
    if (!(e instanceof s.Valideringsfeil)) throw e;
  }
}

export async function lagreLading(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  try {
    const id = bilId(f);
    const kwh = Number((s.paakrevdTekst(f, "kwh", "kWh")).replace(",", "."));
    if (!Number.isFinite(kwh)) throw new s.Valideringsfeil("kWh er ikke et tall.");
    const prisTekst = s.tekst(f, "kr_per_kwh");
    const orePerKwh = prisTekst ? Math.round(Number(prisTekst.replace(",", ".")) * 100 * 100) / 100 : null;
    if (orePerKwh != null && !Number.isFinite(orePerKwh)) throw new s.Valideringsfeil("kr/kWh er ikke et tall.");
    const sted = s.paakrevdTekst(f, "sted", "Sted") as Ladested;
    if (!(LADESTEDER as readonly string[]).includes(sted)) throw new s.Valideringsfeil("Ugyldig sted.");
    await registrerLading({
      userId: bruker.id,
      vehicleId: id,
      dato: s.paakrevdDato(f, "dato", "Dato"),
      kwh,
      belop: s.belop(f, "belop", "Totalbeløp"),
      orePerKwh,
      sted,
      km: s.kmVerdi(f, "km", "Km-stand"),
      notat: s.tekst(f, "notat"),
    });
    oppdater(id);
    return { ok: "Lading registrert." };
  } catch (e) {
    return feil(e);
  }
}

export async function lagrePost(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  try {
    const id = bilId(f);
    const kat = s.paakrevdTekst(f, "kategori", "Kategori");
    if (!(KATEGORIER as readonly string[]).includes(kat)) throw new s.Valideringsfeil("Ugyldig kategori.");
    const data = {
      kategori: kat as (typeof KATEGORIER)[number],
      beskrivelse: s.tekst(f, "beskrivelse"),
      belop: s.paakrevdBelop(f, "belop", "Beløp"),
      frekvens: s.paakrevdTekst(f, "frekvens", "Frekvens") as "maanedlig" | "kvartalsvis" | "aarlig",
      startDato: s.paakrevdDato(f, "start_dato", "Startdato"),
      sluttDato: s.dato(f, "slutt_dato", "Sluttdato"),
    };
    const postId = s.id(f, "post_id");
    const r = postId ? await endrePost(bruker.id, postId, data) : await opprettPost(bruker.id, { vehicleId: id, ...data });
    oppdater(id);
    revalidatePath("/kostnader/faste");
    return { ok: r.opprettetOppforinger > 0 ? `Lagret. ${r.opprettetOppforinger} oppføring(er) ble opprettet for perioder som allerede har startet.` : "Lagret." };
  } catch (e) {
    return feil(e);
  }
}

export async function settPostAktiv(f: FormData): Promise<void> {
  const bruker = await krevBruker();
  try {
    const postId = s.id(f, "post_id");
    if (!postId) return;
    await endrePost(bruker.id, postId, { aktiv: f.get("aktiv") === "1" });
    revalidatePath("/kostnader/faste");
    revalidatePath("/");
  } catch (e) {
    if (!(e instanceof s.Valideringsfeil)) throw e;
  }
}

export async function fjernPost(f: FormData): Promise<void> {
  const bruker = await krevBruker();
  try {
    const postId = s.id(f, "post_id");
    if (!postId) return;
    await slettPost(bruker.id, postId);
    revalidatePath("/kostnader/faste");
    revalidatePath("/");
  } catch (e) {
    if (!(e instanceof s.Valideringsfeil)) throw e;
  }
}
