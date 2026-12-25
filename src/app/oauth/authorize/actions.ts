"use server";
import { redirect } from "next/navigation";
import { hentBruker, sjekkInnlogging } from "@/lib/auth";
import { OAuthFeil, lagKode, validerAutorisasjon } from "@/lib/oauth";

function les(f: FormData): Record<string, string | undefined> {
  const p: Record<string, string | undefined> = {};
  for (const k of ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state"]) {
    const v = f.get(k);
    p[k] = typeof v === "string" ? v : undefined;
  }
  return p;
}

function tilbake(redirectUri: string, params: Record<string, string | null>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v);
  return u.toString();
}

export async function godkjenn(_prev: unknown, f: FormData): Promise<{ feil: string } | null> {
  let a;
  try {
    // Valider alt på nytt: skjulte felt kan være endret
    a = await validerAutorisasjon(les(f));
  } catch (e) {
    if (e instanceof OAuthFeil) return { feil: e.message };
    throw e;
  }
  // Innlogget i nettleseren: bruk den brukeren. Ellers logg inn med e-post og passord.
  let bruker = await hentBruker();
  if (!bruker) {
    const r = await sjekkInnlogging(String(f.get("epost") ?? ""), String(f.get("passord") ?? ""));
    if ("feil" in r) return { feil: r.feil };
    bruker = r;
  }
  const kode = await lagKode(a, bruker.id);
  redirect(tilbake(a.redirectUri, { code: kode, state: a.state }));
}

export async function avvis(f: FormData): Promise<void> {
  const a = await validerAutorisasjon(les(f)).catch(() => null);
  if (!a) redirect("/");
  redirect(tilbake(a.redirectUri, { error: "access_denied", state: a.state }));
}
