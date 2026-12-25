import { and, asc, eq } from "drizzle-orm";
import type { Db, Tx } from "./index";
import { entry, odometerReading, type NewEntry, type Entry } from "./schema";

type Conn = Db | Tx;

/**
 * Regel: har en oppføring km, finnes det nøyaktig én odometer_reading (kilde = oppforing)
 * knyttet til den. Uten km fjernes avlesningen.
 */
export async function synkKmFraOppforing(tx: Conn, e: Pick<Entry, "id" | "vehicleId" | "dato" | "km">): Promise<void> {
  if (e.km == null) {
    await tx.delete(odometerReading).where(eq(odometerReading.entryId, e.id));
    return;
  }
  const oppdatert = await tx
    .update(odometerReading)
    .set({ km: e.km, dato: e.dato, vehicleId: e.vehicleId })
    .where(eq(odometerReading.entryId, e.id))
    .returning({ id: odometerReading.id });
  if (oppdatert.length === 0) {
    await tx.insert(odometerReading).values({
      vehicleId: e.vehicleId,
      entryId: e.id,
      dato: e.dato,
      km: e.km,
      kilde: "oppforing",
    });
  }
}

/** Oppretter en oppføring og synker km-avlesning i samme transaksjon. */
export async function opprettOppforing(db: Db, data: NewEntry): Promise<Entry> {
  return db.transaction(async (tx) => {
    const [ny] = await tx.insert(entry).values(data).returning();
    await synkKmFraOppforing(tx, ny!);
    return ny!;
  });
}

/** Oppdaterer en oppføring og synker km-avlesning i samme transaksjon. */
export async function oppdaterOppforing(
  db: Db,
  id: number,
  data: Partial<Omit<NewEntry, "id" | "vehicleId">>,
): Promise<Entry | null> {
  return db.transaction(async (tx) => {
    const [e] = await tx.update(entry).set(data).where(eq(entry.id, id)).returning();
    if (!e) return null;
    await synkKmFraOppforing(tx, e);
    return e;
  });
}

/** Sletter en oppføring. Tilknyttet km-avlesning slettes via ON DELETE CASCADE. */
export async function slettOppforing(db: Db, id: number, vehicleId: number): Promise<void> {
  await db.delete(entry).where(and(eq(entry.id, id), eq(entry.vehicleId, vehicleId)));
}

/** Alle avlesninger for en bil, eldste først. */
export async function kmAvlesninger(db: Conn, vehicleId: number) {
  return db
    .select()
    .from(odometerReading)
    .where(eq(odometerReading.vehicleId, vehicleId))
    .orderBy(asc(odometerReading.dato), asc(odometerReading.km));
}
