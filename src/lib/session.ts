/** Signering og verifisering av session-cookie. Ingen Node-spesifikke API-er, brukes også i proxy. */
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "bilhold_session";
export const SESSION_VARIGHET_SEK = 60 * 60 * 24 * 30; // 30 dager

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
export async function lesSession(token: string | undefined): Promise<{ userId: number; versjon: number } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, nokkel(), { algorithms: ["HS256"] });
    const userId = Number(payload.sub);
    const versjon = Number(payload.v);
    if (!Number.isInteger(userId) || userId <= 0 || !Number.isInteger(versjon)) return null;
    return { userId, versjon };
  } catch {
    return null;
  }
}

export async function erGyldigToken(token: string | undefined): Promise<boolean> {
  return (await lesSession(token)) != null;
}
