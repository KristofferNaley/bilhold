import "server-only";
import { erGyldigRegnr, forsteKjoretoy, hentUttrekk, normaliserRegnr, type SvvUttrekk } from "./extract";
import type { KjoretoydataResponse } from "./types";
import { tolkSvar, type SvvFeil } from "./errors";
import { hentSvvNokkel } from "./nokkel";
import { loggHendelse } from "../logg";

export const STANDARD_SVV_URL = "https://akfell-datautlevering.atlas.vegvesen.no/enkeltoppslag/kjoretoydata";

export type SvvResultat =
  | { ok: true; regnr: string; snapshot: KjoretoydataResponse; uttrekk: SvvUttrekk }
  | { ok: false; feil: SvvFeil };

/**
 * Slår opp et kjennemerke hos Statens vegvesen. Kun server-side: nøkkelen leses fra
 * databasen og sendes aldri til nettleseren.
 */
export async function slaaOppRegnr(input: string, opts: { signal?: AbortSignal } = {}): Promise<SvvResultat> {
  const regnr = normaliserRegnr(input);
  if (!erGyldigRegnr(regnr)) return { ok: false, feil: { kode: "ugyldig_regnr" } };

  const key = await hentSvvNokkel();
  if (!key) return { ok: false, feil: { kode: "mangler_nokkel" } };

  const url = new URL(process.env.SVV_API_URL?.trim() || STANDARD_SVV_URL);
  url.searchParams.set("kjennemerke", regnr);

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "SVV-Authorization": `Apikey ${key}`, Accept: "application/json" },
      cache: "no-store",
      signal: opts.signal ?? AbortSignal.timeout(15_000),
    });
  } catch (e) {
    // Bare feiltypen: meldingen kan inneholde headeren med nøkkelen
    console.error("SVV-oppslag feilet:", (e as Error).name);
    await loggHendelse("svv", "nettverk", { ok: false });
    return { ok: false, feil: { kode: "nettverk" } };
  }

  let body: KjoretoydataResponse | null = null;
  if (res.status !== 204) {
    try {
      body = (await res.json()) as KjoretoydataResponse;
    } catch {
      body = null;
    }
  }

  const feil = tolkSvar(res.status, body, res.headers.get("retry-after"));
  // «Ukjent regnr» er et gyldig svar fra tjenesten
  const svarte = !feil || feil.kode === "ukjent_regnr";
  await loggHendelse("svv", svarte ? "svar" : feil.kode, { ok: svarte });
  if (feil) return { ok: false, feil };

  const k = forsteKjoretoy(body!);
  if (!k) return { ok: false, feil: { kode: "ukjent_regnr" } };
  return { ok: true, regnr, snapshot: body!, uttrekk: hentUttrekk(k) };
}
