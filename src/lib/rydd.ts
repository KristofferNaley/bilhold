import "server-only";
/** Fjerner biler som har vært slettet i mer enn 30 dager (inkludert filer på disk). Alt annet beholdes. */
import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { attachment, vehicle } from "@/db/schema";
import { SLETTET_BIL_DAGER } from "./tjenester";
import { slettFilerFraDisk } from "./uploads";

export async function ryddSlettedeBiler(): Promise<number> {
  const gamle = await db
    .select({ id: vehicle.id })
    .from(vehicle)
    .where(sql`${vehicle.slettet} is not null and ${vehicle.slettet} < now() - make_interval(days => ${SLETTET_BIL_DAGER})`);
  if (gamle.length === 0) return 0;
  const ider = gamle.map((b) => b.id);
  const filer = await db.select({ filsti: attachment.filsti, thumbFilsti: attachment.thumbFilsti }).from(attachment).where(inArray(attachment.vehicleId, ider));
  for (const f of filer) await slettFilerFraDisk(f);
  await db.delete(vehicle).where(inArray(vehicle.id, ider));
  return ider.length;
}
