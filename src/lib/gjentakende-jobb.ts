import "server-only";
/**
 * Genererer oppføringer fra gjentakende poster. Idempotent: (post, periode) har unik indeks og
 * innlegging bruker ON CONFLICT DO NOTHING, så flere kjøringer samme dag (eller etter omstart) gir ingen duplikater.
 * Tar igjen perioder som ble hoppet over mens appen sto nede. `generert_til` hindrer at en oppføring brukeren har slettet
 * lages på nytt.
 */
import { and, eq, isNull } from "drizzle-orm";
import { db as standardDb, type Db } from "@/db";
import { entry, gjentakendePost, vehicle } from "@/db/schema";
import { iDag } from "./dato";
import { perioderTil } from "./gjentakende";

export interface GenereringsResultat {
  poster: number;
  opprettet: number;
}

export async function genererGjentakende(idag: string = iDag(), db: Db = standardDb): Promise<GenereringsResultat> {
  const poster = await db
    .select({ p: gjentakendePost })
    .from(gjentakendePost)
    .innerJoin(vehicle, eq(vehicle.id, gjentakendePost.vehicleId))
    .where(and(eq(gjentakendePost.aktiv, true), isNull(vehicle.slettet)));
  let opprettet = 0;
  for (const { p } of poster) {
    const perioder = perioderTil(p, idag).filter((d) => !p.genertTil || d > p.genertTil);
    if (perioder.length === 0) continue;
    const rader = await db
      .insert(entry)
      .values(
        perioder.map((periode) => ({
          vehicleId: p.vehicleId,
          dato: periode,
          datoPresisjon: "dag" as const,
          kategori: p.kategori,
          belop: p.belop,
          notat: p.beskrivelse,
          kilde: "gjentakende",
          gjentakendePostId: p.id,
          gjentakendePeriode: periode,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: entry.id });
    opprettet += rader.length;
    await db.update(gjentakendePost).set({ genertTil: perioder[perioder.length - 1]! }).where(eq(gjentakendePost.id, p.id));
  }
  return { poster: poster.length, opprettet };
}
