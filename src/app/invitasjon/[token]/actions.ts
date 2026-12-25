"use server";
import { redirect } from "next/navigation";
import { startSession } from "@/lib/auth";
import { loggHendelse } from "@/lib/logg";
import { brukInvitasjon } from "@/lib/brukere";
import { Valideringsfeil } from "@/lib/skjema";

type State = { feil: string; verdier: { navn: string; epost: string } } | null;

export async function registrer(_p: State, f: FormData): Promise<State> {
  const navn = String(f.get("navn") ?? "");
  const epost = String(f.get("epost") ?? "");
  const passord = String(f.get("passord") ?? "");
  if (passord !== String(f.get("gjenta") ?? "")) return { feil: "Passordene er ikke like.", verdier: { navn, epost } };
  try {
    const u = await brukInvitasjon(String(f.get("token") ?? ""), { navn, epost, passord });
    await loggHendelse("system", "Ny bruker registrert via invitasjon", { brukerId: u.id });
    await startSession(u);
  } catch (e) {
    if (e instanceof Valideringsfeil) return { feil: e.message, verdier: { navn, epost } };
    throw e;
  }
  redirect("/");
}
