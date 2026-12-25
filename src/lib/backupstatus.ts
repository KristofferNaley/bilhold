import "server-only";
/** Siste vellykkede backup. Skrives av scripts/backup.sh når hele kopien er på plass. */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { innstilling } from "@/db/schema";

export const BACKUP_NOKKEL = "siste_backup";
export const BACKUP_FOR_GAMMEL_TIMER = 48;

export async function backupStatus(naa = new Date()) {
  const [r] = await db.select().from(innstilling).where(eq(innstilling.nokkel, BACKUP_NOKKEL));
  if (!r) return null;
  let v: { database?: number; filer?: number } = {};
  try {
    v = JSON.parse(r.verdi);
  } catch {
    // Tidspunktet er det viktige
  }
  return {
    tid: r.oppdatert,
    database: Number(v.database) || 0,
    filer: Number(v.filer) || 0,
    forGammel: naa.getTime() - r.oppdatert.getTime() > BACKUP_FOR_GAMMEL_TIMER * 3_600_000,
  };
}
