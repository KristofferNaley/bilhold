"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { normaliserEpost, sjekkPassordKrav, startSession } from "@/lib/auth";
import { loggHendelse } from "@/lib/logg";
import { fullforOppsett } from "@/lib/oppsett";
export type OppsettState = { feil: string; verdier: Record<string, string> } | null;

export async function opprettAdmin(_prev: OppsettState, f: FormData): Promise<OppsettState> {
  const t = (n: string) => String(f.get(n) ?? "");
  const verdier = { kode: t("kode"), navn: t("navn").trim(), epost: normaliserEpost(t("epost")) };
  const passord = t("passord");
  const feil = (m: string) => ({ feil: m, verdier });

  if (!verdier.navn || verdier.navn.length > 100) return feil("Skriv navnet ditt.");
  if (!z.email().safeParse(verdier.epost).success) return feil("Skriv en gyldig e-postadresse.");
  const krav = sjekkPassordKrav(passord);
  if (krav) return feil(krav);
  if (passord !== t("gjenta")) return feil("Passordene er ikke like.");

  const r = await fullforOppsett({ ...verdier, passord });
  if ("feil" in r) return feil(r.feil);
  await loggHendelse("system", "Førstegangsoppsett fullført", { brukerId: r.id });
  await startSession(r);
  redirect("/");
}
