"use server";
/** Lagring og sletting av forsikringsavtaler. Reglene ligger i lib/forsikring-tjenester.ts. */
import { revalidatePath } from "next/cache";
import { krevBruker } from "@/lib/auth";
import { endreAvtale, opprettAvtale, pauseFastKostnad, settAvtaleSomFastKostnad, slettAvtale, type AvtaleInput } from "@/lib/forsikring-tjenester";
import { dato } from "@/lib/format";
import * as s from "@/lib/skjema";
import type { SkjemaState } from "@/components/Skjema";

export async function lagreAvtale(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  return s.medValidering(async () => {
    const vehicleId = s.id(f, "vehicle_id");
    if (!vehicleId) throw new s.Valideringsfeil("Ukjent bil.");
    const id = s.id(f, "avtale_id");
    const grenseValg = s.tekst(f, "km_grense_valg");
    const data: AvtaleInput = {
      selskap: s.paakrevdTekst(f, "selskap", "Selskap"),
      // En eldre avtale kan mangle startdato; tjenesten krever den for nye
      fraDato: s.dato(f, "fra", "Fra-dato"),
      tilDato: s.dato(f, "til", "Til-dato"),
      startKm: s.kmVerdi(f, "start_km", "Km ved start"),
      sluttKm: s.kmVerdi(f, "slutt_km", "Km ved slutt"),
      premie: s.belop(f, "premie", "Premie"),
      kmGrense: grenseValg === "egen" ? s.kmVerdi(f, "km_grense_egen", "Km-grense") : grenseValg ? Number(grenseValg) : null,
      egenandel: s.belop(f, "egenandel", "Egenandel"),
      fornyelse: s.dato(f, "fornyelse", "Fornyelsesdato"),
      betaling: s.tekst(f, "betaling") as AvtaleInput["betaling"],
    };
    const fastKostnad = f.get("fast_kostnad") === "1";
    // Sjekkes før lagring, så en feil her ikke etterlater en halvferdig avtale
    if (fastKostnad && (!data.premie || !data.betaling || !(data.fornyelse || data.fraDato))) {
      throw new s.Valideringsfeil("For å legge premien inn som fast kostnad må premie, betalingsfrekvens og fornyelsesdato være fylt ut.");
    }
    const a = id ? await endreAvtale(bruker.id, vehicleId, id, data) : await opprettAvtale(bruker.id, vehicleId, data);
    if (fastKostnad) await settAvtaleSomFastKostnad(bruker.id, vehicleId, a.id);
    else await pauseFastKostnad(bruker.id, vehicleId, a.id);
    revalidatePath("/", "layout");
    return { ok: a.fraDato ? `Avtalen fra ${dato(a.fraDato)} er lagret.` : "Avtalen er lagret." };
  });
}

export async function slettAvtaleAction(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const bruker = await krevBruker();
  return s.medValidering(async () => {
    const vehicleId = s.id(f, "vehicle_id");
    const id = s.id(f, "avtale_id");
    if (!vehicleId || !id) throw new s.Valideringsfeil("Fant ikke forsikringsavtalen.");
    await slettAvtale(bruker.id, vehicleId, id);
    revalidatePath("/", "layout");
    return { ok: "Avtalen er slettet." };
  });
}
