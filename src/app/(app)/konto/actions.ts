"use server";
/** Handlingene i «Min konto». Hver av dem virker bare på den innloggede brukeren. */
import { and, eq, notExists } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { appUser, oauthClient, oauthToken, pushAbonnement } from "@/db/schema";
import { bekreftPassord, krevBruker, settPassord, sjekkPassordKrav, startSession } from "@/lib/auth";
import { loggHendelse } from "@/lib/logg";
import { iDag } from "@/lib/dato";
import { oppdaterProfil } from "@/lib/brukere";
import { gjenopprettBil } from "@/lib/tjenester";
import { fjernAbonnement, hentVapid, lagreAbonnement, sendTilEnhet } from "@/lib/push";
import { kmVarselBekreftelse } from "@/lib/km-varsel";
import { Valideringsfeil } from "@/lib/skjema";
import type { SkjemaState } from "@/components/Skjema";

function feil(e: unknown): SkjemaState {
  if (e instanceof Valideringsfeil) return { feil: e.message };
  throw e;
}

export async function lagreProfil(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const u = await krevBruker();
  try {
    await oppdaterProfil(u, { navn: String(f.get("navn") ?? ""), epost: String(f.get("epost") ?? "") });
  } catch (e) {
    return feil(e);
  }
  revalidatePath("/", "layout");
  return { ok: "Profil lagret." };
}

export async function endrePassord(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const u = await krevBruker();
  const naa = String(f.get("naa") ?? "");
  const nytt = String(f.get("nytt") ?? "");
  if (!(await bekreftPassord(u, naa))) return { feil: "Nåværende passord er feil." };
  const krav = sjekkPassordKrav(nytt);
  if (krav) return { feil: krav };
  if (nytt !== String(f.get("gjenta") ?? "")) return { feil: "De nye passordene er ikke like." };
  // Ugyldiggjør andre sesjoner, men hold denne innlogget
  await startSession(await settPassord(u.id, nytt));
  await loggHendelse("system", "Byttet passord", { brukerId: u.id });
  return { ok: "Passordet er endret. Andre innlogginger er logget ut." };
}

/** Kobler fra en Claude-klient for denne brukeren. Klienten slettes hvis ingen andre bruker den. */
export async function kobleFra(f: FormData): Promise<void> {
  const u = await krevBruker();
  const id = f.get("id");
  if (typeof id !== "string" || !id) return;
  await db.delete(oauthToken).where(and(eq(oauthToken.clientId, id), eq(oauthToken.userId, u.id)));
  await db
    .delete(oauthClient)
    .where(and(eq(oauthClient.id, id), notExists(db.select().from(oauthToken).where(eq(oauthToken.clientId, id)))));
  revalidatePath("/", "layout");
}

export async function lagreFristDager(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const u = await krevBruker();
  const n = Number(String(f.get("frist_dager") ?? "").trim());
  if (!Number.isInteger(n) || n < 1 || n > 365) return { feil: "Oppgi et helt antall dager mellom 1 og 365." };
  await db.update(appUser).set({ fristDager: n }).where(eq(appUser.id, u.id));
  revalidatePath("/", "layout");
  return { ok: "Lagret." };
}

export async function gjenopprettBilAction(f: FormData): Promise<void> {
  const u = await krevBruker();
  const id = Number(f.get("id"));
  if (!Number.isInteger(id)) return;
  try {
    await gjenopprettBil(u.id, id);
  } catch (e) {
    if (!(e instanceof Valideringsfeil)) throw e;
  }
  revalidatePath("/", "layout");
}

/** Det nettleseren trenger for å slå på varsler, og om denne enheten alt er med. */
export async function kmVarselStatus(endepunkt: string | null): Promise<{ nokkel: string; paa: boolean }> {
  const u = await krevBruker();
  const { publicKey } = await hentVapid();
  if (typeof endepunkt !== "string") return { nokkel: publicKey, paa: false };
  const [r] = await db.select({ id: pushAbonnement.id }).from(pushAbonnement).where(and(eq(pushAbonnement.userId, u.id), eq(pushAbonnement.endepunkt, endepunkt)));
  return { nokkel: publicKey, paa: !!r };
}

/** Slår på varsler på enheten og sender en bekreftelse, så man ser at det virker. */
export async function slaaPaaKmVarsel(abonnement: unknown): Promise<{ feil?: string }> {
  const u = await krevBruker();
  try {
    const rad = await lagreAbonnement(u.id, abonnement);
    if ((await sendTilEnhet(rad, kmVarselBekreftelse())) === "sendt") {
      // Bekreftelsen lover neste måned, så det skal ikke komme et varsel til i denne
      await db.update(appUser).set({ kmVarselMaaned: iDag().slice(0, 7) }).where(eq(appUser.id, u.id));
      return {};
    }
    await fjernAbonnement(u.id, rad.endepunkt);
    return { feil: "Serveren fikk ikke sendt varselet. Prøv igjen om litt." };
  } catch (e) {
    if (e instanceof Valideringsfeil) return { feil: e.message };
    throw e;
  }
}

export async function slaaAvKmVarsel(endepunkt: string): Promise<void> {
  const u = await krevBruker();
  if (typeof endepunkt === "string") await fjernAbonnement(u.id, endepunkt);
}
