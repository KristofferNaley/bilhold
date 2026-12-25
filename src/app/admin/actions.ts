"use server";
/** Administrasjon. Hver eksporterte funksjon starter med krevAdmin(). */
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { fjernTilkobling } from "@/lib/admin";
import { krevAdmin } from "@/lib/auth";
import { lagInvitasjon, settAktiv, trekkInvitasjon } from "@/lib/brukere";
import { loggHendelse } from "@/lib/logg";
import { offentligUrl } from "@/lib/oauth";
import { slettBruker } from "@/lib/slett-bruker";
import { slaaOppRegnr } from "@/lib/svv/client";
import { feilmelding } from "@/lib/svv/errors";
import { lagreSvvNokkel } from "@/lib/svv/nokkel";
import { Valideringsfeil } from "@/lib/skjema";
import type { SkjemaState } from "@/components/Skjema";

const oppdater = () => revalidatePath("/admin", "layout");

function feil(e: unknown): SkjemaState {
  if (e instanceof Valideringsfeil) return { feil: e.message };
  throw e;
}

export async function nyInvitasjon(_p: SkjemaState, f: FormData): Promise<SkjemaState & { lenke?: string }> {
  const admin = await krevAdmin();
  const token = await lagInvitasjon(admin, (f.get("notat") as string | null) ?? null);
  await loggHendelse("system", "Laget en invitasjon", { brukerId: admin.id });
  const base = offentligUrl(new Request("http://x", { headers: await headers() }));
  oppdater();
  return { ok: "Invitasjon laget. Kopier lenken nå – den vises bare én gang.", lenke: `${base}/invitasjon/${token}` };
}

export async function slettInvitasjon(f: FormData): Promise<void> {
  const admin = await krevAdmin();
  const id = Number(f.get("id"));
  if (Number.isInteger(id)) {
    await trekkInvitasjon(id);
    await loggHendelse("system", "Trakk tilbake en invitasjon", { brukerId: admin.id });
  }
  oppdater();
}

export async function settBrukerAktiv(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const admin = await krevAdmin();
  try {
    await settAktiv(admin, Number(f.get("id")), f.get("aktiv") === "1");
    await loggHendelse("system", `${f.get("aktiv") === "1" ? "Aktiverte" : "Deaktiverte"} bruker nr. ${Number(f.get("id"))}`, { brukerId: admin.id });
  } catch (e) {
    return feil(e);
  }
  oppdater();
  return null;
}

export async function slettBrukerAction(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const admin = await krevAdmin();
  try {
    await slettBruker(admin, Number(f.get("id")));
    await loggHendelse("system", `Slettet bruker nr. ${Number(f.get("id"))}`, { brukerId: admin.id });
  } catch (e) {
    return feil(e);
  }
  oppdater();
  return null;
}

export async function lagreSvvNokkelAction(_p: SkjemaState, f: FormData): Promise<SkjemaState> {
  const admin = await krevAdmin();
  try {
    await lagreSvvNokkel(String(f.get("svv_nokkel") ?? ""));
    await loggHendelse("system", "Byttet SVV-nøkkelen", { brukerId: admin.id });
  } catch (e) {
    return feil(e);
  }
  oppdater();
  return { ok: "Nøkkelen er lagret." };
}

/** Gjør ett oppslag med lagret nøkkel. Et svar om selve regnummeret betyr at nøkkelen ble godtatt. */
export async function testSvvAction(_p: SkjemaState): Promise<SkjemaState> {
  await krevAdmin();
  const r = await slaaOppRegnr("EB12345");
  if (r.ok || r.feil.kode === "ukjent_regnr" || r.feil.kode === "ikke_tilgjengelig") {
    return { ok: "Tilkoblingen virker. Statens vegvesen godtok nøkkelen." };
  }
  return { feil: feilmelding(r.feil) };
}

/** Kobler fra en Claude-tilkobling for en hvilken som helst bruker. */
export async function kobleFraAdmin(f: FormData): Promise<void> {
  const admin = await krevAdmin();
  const klient = f.get("id");
  const userId = Number(f.get("bruker_id"));
  if (typeof klient !== "string" || !klient || !Number.isInteger(userId)) return;
  await fjernTilkobling(klient, userId);
  await loggHendelse("system", `Koblet fra en MCP-tilkobling for bruker nr. ${userId}`, { brukerId: admin.id });
  oppdater();
}
