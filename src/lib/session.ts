/** Signering og verifisering av session-cookie. Ingen Node-spesifikke API-er, brukes også i proxy. */
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "bilhold_session";
/** 90 dager uten bruk. Fornyes når appen brukes (se proxy.ts), så det månedlige varselet ikke krever ny innlogging. */
export const SESSION_VARIGHET_SEK = 60 * 60 * 24 * 90;
const FORNY_ETTER_SEK = 60 * 60 * 24;

export const sessionCookie = (secure: boolean) => ({ httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: SESSION_VARIGHET_SEK });

function nokkel(): Uint8Array {
  const s = process.env.APP_SECRET?.trim() || process.env.SESSION_SECRET || "";
  if (s.length < 32) throw new Error("APP_SECRET må være satt og minst 32 tegn");
  return new TextEncoder().encode(s);
}

export async function lagSessionToken(userId: number, versjon: number): Promise<string> {
  return new SignJWT({ v: versjon })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_VARIGHET_SEK}s`)
    .sign(nokkel());
}

/** Gyldig signatur og ikke utløpt. Om brukeren fortsatt er aktiv sjekkes server-side mot databasen. */
export async function lesSession(token: string | undefined): Promise<{ userId: number; versjon: number; utstedt: number } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, nokkel(), { algorithms: ["HS256"] });
    const userId = Number(payload.sub);
    const versjon = Number(payload.v);
    if (!Number.isInteger(userId) || userId <= 0 || !Number.isInteger(versjon)) return null;
    return { userId, versjon, utstedt: payload.iat ?? 0 };
  } catch {
    return null;
  }
}

/**
 * Nytt token når det gamle er over ett døgn, ellers null. Versjonen beholdes,
 * så en sesjon som er ugyldig etter passordbytte eller deaktivering fortsatt blir avvist.
 */
export async function fornyetToken(s: { userId: number; versjon: number; utstedt: number }, naaSek = Date.now() / 1000): Promise<string | null> {
  return naaSek - s.utstedt > FORNY_ETTER_SEK ? lagSessionToken(s.userId, s.versjon) : null;
}
