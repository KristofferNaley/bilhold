import "server-only";
/** SVV-nøkkelen ligger kryptert i databasen. Den kan bare skrives og erstattes, aldri leses ut til klienten. */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { innstilling } from "@/db/schema";
import { dekrypter, krypter } from "../hemmelighet";
import { Valideringsfeil } from "../skjema";
import { SVV_NOKKEL, gyldigNokkelformat } from "./nokkelformat";

async function rad() {
  const [r] = await db.select().from(innstilling).where(eq(innstilling.nokkel, SVV_NOKKEL));
  return r ?? null;
}

/** Bare for kall til Statens vegvesen. */
export async function hentSvvNokkel(): Promise<string | null> {
  const r = await rad();
  return r ? dekrypter(r.verdi) : null;
}

export type SvvStatus =
  | { satt: false }
  | { satt: true; leselig: boolean; sisteFire: string | null; oppdatert: Date };

export async function svvStatus(): Promise<SvvStatus> {
  const r = await rad();
  if (!r) return { satt: false };
  const k = dekrypter(r.verdi);
  return { satt: true, leselig: k != null, sisteFire: k?.slice(-4) ?? null, oppdatert: r.oppdatert };
}

export async function harSvvNokkel(): Promise<boolean> {
  return (await hentSvvNokkel()) != null;
}

export async function lagreSvvNokkel(inn: string): Promise<void> {
  const k = inn.trim();
  // Meldingen må aldri gjengi det brukeren skrev
  if (!gyldigNokkelformat(k)) throw new Valideringsfeil("Nøkkelen må være 8–200 tegn uten mellomrom.");
  const verdi = krypter(k);
  await db
    .insert(innstilling)
    .values({ nokkel: SVV_NOKKEL, verdi })
    .onConflictDoUpdate({ target: innstilling.nokkel, set: { verdi, oppdatert: new Date() } });
}
