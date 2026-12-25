import "server-only";
import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { appUser, oauthClient, oauthCode, oauthToken } from "@/db/schema";
import { erTillattRedirect, nyttToken, pkceOk, redirectMatcher, sha256 } from "./oauth-krypto";

export const ACCESS_TTL_SEK = 60 * 60; // 1 time
export const REFRESH_TTL_SEK = 60 * 60 * 24 * 90; // 90 dager, roteres ved bruk
const KODE_TTL_SEK = 5 * 60;

/** Offentlig adresse. APP_URL i env vinner (PUBLIC_URL godtas for eldre installasjoner); ellers utledet fra proxy-headere. */
export function offentligUrl(req?: Request): string {
  const env = (process.env.APP_URL?.trim() || process.env.PUBLIC_URL?.trim())?.replace(/\/$/, "");
  if (env) return env;
  if (!req) return "http://localhost:3000";
  const h = req.headers;
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() || new URL(req.url).protocol.replace(":", "");
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? new URL(req.url).host;
  return `${proto}://${host}`;
}

export const mcpUrl = (base: string) => `${base}/api/mcp`;

export class OAuthFeil extends Error {
  constructor(
    public kode: string,
    beskrivelse: string,
    public status = 400,
  ) {
    super(beskrivelse);
  }
}

// --- Klienter (RFC 7591) ---

export async function registrerKlient(redirectUris: unknown, navn: unknown) {
  if (!Array.isArray(redirectUris) || redirectUris.length === 0 || redirectUris.length > 10) {
    throw new OAuthFeil("invalid_redirect_uri", "redirect_uris mangler");
  }
  for (const u of redirectUris) {
    if (typeof u !== "string" || !erTillattRedirect(u)) {
      throw new OAuthFeil("invalid_redirect_uri", `Redirect-URI er ikke tillatt: ${String(u)}`);
    }
  }
  // Rydd bort registreringer som aldri ble godkjent (eldre enn ett døgn, uten tokens), og sett et tak
  await db.execute(
    sql`delete from oauth_client c where c.opprettet < now() - interval '1 day' and not exists (select 1 from oauth_token t where t.client_id = c.id)`,
  );
  const [{ antall }] = (await db.select({ antall: count() }).from(oauthClient)) as [{ antall: number }];
  if (antall >= 50) throw new OAuthFeil("temporarily_unavailable", "For mange registrerte klienter. Prøv igjen senere.");
  const id = `bh_${nyttToken(16)}`;
  const klientNavn = typeof navn === "string" && navn.trim() ? navn.trim().slice(0, 100) : "Ukjent klient";
  const [k] = await db.insert(oauthClient).values({ id, navn: klientNavn, redirectUris: redirectUris as string[] }).returning();
  return k!;
}

export async function hentKlient(id: string) {
  const [k] = await db.select().from(oauthClient).where(eq(oauthClient.id, id));
  return k ?? null;
}

export interface AutorisasjonsForesporsel {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  klientNavn: string;
}

/** Validerer parametrene til /oauth/authorize. Feil før redirect_uri er verifisert vises på siden, aldri som redirect. */
export async function validerAutorisasjon(p: Record<string, string | undefined>): Promise<AutorisasjonsForesporsel> {
  const klient = p.client_id ? await hentKlient(p.client_id) : null;
  if (!klient) throw new OAuthFeil("invalid_client", "Ukjent klient. Prøv å koble til på nytt fra Claude.");
  const redirectUri = p.redirect_uri ?? klient.redirectUris[0];
  if (!redirectUri || !redirectMatcher(klient.redirectUris, redirectUri) || !erTillattRedirect(redirectUri)) {
    throw new OAuthFeil("invalid_request", "Ugyldig redirect_uri.");
  }
  if (p.response_type !== "code") throw new OAuthFeil("unsupported_response_type", "Bare response_type=code støttes.");
  if (!p.code_challenge || p.code_challenge_method !== "S256") {
    throw new OAuthFeil("invalid_request", "PKCE med S256 er påkrevd.");
  }
  return { clientId: klient.id, redirectUri, codeChallenge: p.code_challenge, state: p.state ?? null, klientNavn: klient.navn };
}

export async function lagKode(a: AutorisasjonsForesporsel, userId: number): Promise<string> {
  const kode = nyttToken();
  await db.delete(oauthCode).where(lt(oauthCode.utloper, new Date()));
  await db.insert(oauthCode).values({
    kodeHash: sha256(kode),
    clientId: a.clientId,
    userId,
    redirectUri: a.redirectUri,
    codeChallenge: a.codeChallenge,
    utloper: new Date(Date.now() + KODE_TTL_SEK * 1000),
  });
  return kode;
}

export interface TokenSvar {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

function nyeTokens() {
  const access = nyttToken();
  const refresh = nyttToken();
  const naa = Date.now();
  return {
    access,
    refresh,
    rad: {
      accessHash: sha256(access),
      accessUtloper: new Date(naa + ACCESS_TTL_SEK * 1000),
      refreshHash: sha256(refresh),
      refreshUtloper: new Date(naa + REFRESH_TTL_SEK * 1000),
    },
  };
}

const svar = (access: string, refresh: string): TokenSvar => ({
  access_token: access,
  token_type: "Bearer",
  expires_in: ACCESS_TTL_SEK,
  refresh_token: refresh,
  scope: "bilhold",
});

/** authorization_code → tokens. Koden kan bare brukes én gang. */
export async function byttKode(p: { code?: string; code_verifier?: string; client_id?: string; redirect_uri?: string }): Promise<TokenSvar> {
  if (!p.code || !p.code_verifier || !p.client_id) throw new OAuthFeil("invalid_request", "code, code_verifier og client_id er påkrevd");
  // Slett med én gang (engangsbruk), også hvis noe under feiler
  const [k] = await db.delete(oauthCode).where(eq(oauthCode.kodeHash, sha256(p.code))).returning();
  if (!k || k.utloper < new Date()) throw new OAuthFeil("invalid_grant", "Ugyldig eller utløpt kode");
  if (k.clientId !== p.client_id) throw new OAuthFeil("invalid_grant", "Koden tilhører en annen klient");
  if (p.redirect_uri && p.redirect_uri !== k.redirectUri) throw new OAuthFeil("invalid_grant", "redirect_uri stemmer ikke");
  if (!pkceOk(p.code_verifier, k.codeChallenge)) throw new OAuthFeil("invalid_grant", "PKCE-verifisering feilet");
  const t = nyeTokens();
  await db.insert(oauthToken).values({ clientId: k.clientId, userId: k.userId, ...t.rad });
  return svar(t.access, t.refresh);
}

/** refresh_token → nye tokens. Refresh-tokenet roteres. */
export async function fornyToken(p: { refresh_token?: string; client_id?: string }): Promise<TokenSvar> {
  if (!p.refresh_token) throw new OAuthFeil("invalid_request", "refresh_token er påkrevd");
  const t = nyeTokens();
  const [rad] = await db
    .update(oauthToken)
    .set(t.rad)
    .where(and(eq(oauthToken.refreshHash, sha256(p.refresh_token)), gt(oauthToken.refreshUtloper, new Date())))
    .returning();
  if (!rad) throw new OAuthFeil("invalid_grant", "Ugyldig eller utløpt refresh_token");
  if (p.client_id && p.client_id !== rad.clientId) {
    await db.delete(oauthToken).where(eq(oauthToken.id, rad.id));
    throw new OAuthFeil("invalid_grant", "Tokenet tilhører en annen klient");
  }
  return svar(t.access, t.refresh);
}

/** Sjekker Bearer-token for MCP. Returnerer klient-id eller null. */
export async function verifiserAccess(
  authorization: string | null,
): Promise<{ clientId: string; userId: number; token: string } | null> {
  const m = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  if (!m) return null;
  const [rad] = await db
    .select({ id: oauthToken.id, clientId: oauthToken.clientId, userId: oauthToken.userId, sistBrukt: oauthToken.sistBrukt })
    .from(oauthToken)
    .innerJoin(appUser, and(eq(appUser.id, oauthToken.userId), eq(appUser.aktiv, true)))
    .where(and(eq(oauthToken.accessHash, sha256(m[1]!)), gt(oauthToken.accessUtloper, new Date())));
  if (!rad) return null;
  // Oppdater "sist brukt" maks én gang per minutt
  if (!rad.sistBrukt || Date.now() - rad.sistBrukt.getTime() > 60_000) {
    await db.update(oauthToken).set({ sistBrukt: new Date() }).where(eq(oauthToken.id, rad.id));
  }
  return { clientId: rad.clientId, userId: rad.userId, token: m[1]! };
}
