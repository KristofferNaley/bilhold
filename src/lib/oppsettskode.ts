/** Engangskoden for førstegangsoppsett. Uten «server-only», siden migrate.ts bruker den. */
import { createHash, randomBytes } from "node:crypto";

export const OPPSETT_NOKKEL = "oppsettskode_hash";

// 32 tegn uten 0/O og 1/I, så koden er lett å skrive av fra loggen
const TEGN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function lagOppsettskode(): string {
  const s = [...randomBytes(16)].map((b) => TEGN[b % 32]).join("");
  return s.match(/.{4}/g)!.join("-");
}

export const hashOppsettskode = (kode: string) =>
  createHash("sha256")
    .update(kode.toUpperCase().replace(/[^A-Z0-9]/g, ""))
    .digest("hex");
