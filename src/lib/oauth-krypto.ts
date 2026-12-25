/** Rene hjelpere for OAuth/PKCE. Ingen database, så de kan testes direkte. */
import { createHash, randomBytes } from "node:crypto";

export const base64url = (b: Buffer) => b.toString("base64url");
export const nyttToken = (bytes = 32) => base64url(randomBytes(bytes));
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** PKCE S256: BASE64URL(SHA256(verifier)) === challenge. Verifier skal være 43–128 tegn (RFC 7636). */
export function pkceOk(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  return base64url(createHash("sha256").update(verifier).digest()) === challenge;
}

const STANDARD_VERTER = ["claude.ai", "claude.com"];

/**
 * Tillatte redirect-URI-er: https på claude.ai/claude.com (eller verter i OAUTH_REDIRECT_HOSTS),
 * og loopback (localhost/127.0.0.1) for Claude Code og Claude Desktop.
 */
export function erTillattRedirect(uri: string, ekstraVerter: string | undefined = process.env.OAUTH_REDIRECT_HOSTS): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]")) return true;
  if (u.protocol !== "https:") return false;
  const verter = [...STANDARD_VERTER, ...(ekstraVerter ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)];
  return verter.some((v) => u.hostname === v || u.hostname.endsWith(`.${v}`));
}

/** Loopback-redirect kan ha vilkårlig port (RFC 8252 §7.3); ellers kreves eksakt treff. */
export function redirectMatcher(registrert: string[], oppgitt: string): boolean {
  if (registrert.includes(oppgitt)) return true;
  let o: URL;
  try {
    o = new URL(oppgitt);
  } catch {
    return false;
  }
  if (o.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(o.hostname)) return false;
  return registrert.some((r) => {
    try {
      const u = new URL(r);
      return u.protocol === "http:" && u.hostname === o.hostname && u.pathname === o.pathname;
    } catch {
      return false;
    }
  });
}
