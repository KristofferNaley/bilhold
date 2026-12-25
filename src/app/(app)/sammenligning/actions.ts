"use server";
import { revalidatePath } from "next/cache";
import { krevBruker } from "@/lib/auth";
import { opprettKandidat, slettKandidat } from "@/lib/okonomi-tjenester";
import * as s from "@/lib/skjema";
import type { SkjemaState } from "@/components/Skjema";

const tall = (f: FormData, n: string, label: string): number | null => {
  const t = s.tekst(f, n);
  if (t == null) return null;
  const v = Number(t.replace(/\s/g, "").replace(",", "."));
  if (!Number.isFinite(v)) throw new s.Valideringsfeil(`${label} er ikke et tall.`);
  return v;
};

export async function lagreKandidat(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  try {
    const enhet = s.tekst(f, "forbruk_enhet");
    const forbruk = tall(f, "forbruk", "Forbruk");
    const energi = tall(f, "energipris", "Energipris");
    const kr = (v: number | null) => (v == null ? null : Math.round(v * 100));
    await opprettKandidat(bruker.id, {
      navn: s.paakrevdTekst(f, "navn", "Navn"),
      pris: s.paakrevdBelop(f, "pris", "Pris"),
      forsikringPerAar: s.belop(f, "forsikring", "Forsikring"),
      verditapPerAar: s.belop(f, "verditap", "Verditap"),
      forbruk,
      forbrukEnhet: forbruk != null && (enhet === "kwh_per_100km" || enhet === "l_per_mil") ? enhet : forbruk != null ? "kwh_per_100km" : null,
      energipris: kr(energi),
      notat: s.tekst(f, "notat"),
    });
    revalidatePath("/sammenligning");
    return { ok: "Kandidaten er lagt til." };
  } catch (e) {
    if (e instanceof s.Valideringsfeil) return { feil: e.message };
    throw e;
  }
}

export async function fjernKandidat(f: FormData): Promise<void> {
  const bruker = await krevBruker();
  const id = s.id(f, "id");
  if (!id) return;
  await slettKandidat(bruker.id, id);
  revalidatePath("/sammenligning");
}
