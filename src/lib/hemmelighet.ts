/**
 * Kryptering av hemmeligheter i databasen (AES-256-GCM). Nøkkelen utledes fra APP_SECRET i .env,
 * så en databasedump alene gir ikke noe. SESSION_SECRET brukes for installasjoner fra før APP_SECRET.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

function nokkel(): Buffer {
  const s = process.env.APP_SECRET?.trim() || process.env.SESSION_SECRET?.trim() || "";
  if (s.length < 32) throw new Error("APP_SECRET må være satt og minst 32 tegn");
  return Buffer.from(hkdfSync("sha256", s, "", "bilhold:hemmeligheter:v1", 32));
}

export function krypter(klartekst: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", nokkel(), iv);
  const data = Buffer.concat([c.update(klartekst, "utf8"), c.final()]);
  return ["v1", iv, c.getAuthTag(), data].map((d) => (typeof d === "string" ? d : d.toString("base64url"))).join(".");
}

/** Null hvis verdien ikke kan leses, f.eks. etter at APP_SECRET er byttet. */
export function dekrypter(lagret: string): string | null {
  const [versjon, iv, tag, data] = lagret.split(".");
  if (versjon !== "v1" || !iv || !tag || data === undefined) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", nokkel(), Buffer.from(iv, "base64url"), { authTagLength: 16 });
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
