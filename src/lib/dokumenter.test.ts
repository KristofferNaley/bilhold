/** Integrasjonstest mot en migrert testdatabase (ALDRI produksjon). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("km fra dokumenter (database)", async () => {
  if (!url) return;
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const d = await import("./dokumenter");
  let bilId = 0;

  const km = async () => (await db.select().from(s.odometerReading).where(eq(s.odometerReading.vehicleId, bilId)).orderBy(asc(s.odometerReading.dato))).map((r) => [r.dato, r.km, r.kilde]);
  const nytt = async (dokumentDato: string, verdi: number) => {
    const [a] = await db.insert(s.attachment).values({ vehicleId: bilId, filsti: "x/y.pdf", type: "pdf", mime: "application/pdf", storrelse: 1, originalnavn: "y.pdf", dokumentDato, km: verdi }).returning();
    await d.synkDokumentKm(a!);
    return a!;
  };

  beforeAll(async () => {
    const [b] = await db.insert(s.vehicle).values({ regnr: "TEST002", merke: "Test", modell: "Dokument" }).returning();
    bilId = b!.id;
  });
  afterAll(async () => {
    await db.delete(s.vehicle).where(eq(s.vehicle.id, bilId));
  });

  it("legger km inn én gang, og lar et annet dokument overta når det første slettes", async () => {
    const a = await nytt("2025-03-01", 10_000);
    await nytt("2025-03-01", 10_000);
    expect(await km()).toEqual([["2025-03-01", 10_000, "dokument"]]);
    await db.delete(s.attachment).where(eq(s.attachment.id, a.id));
    expect(await km()).toEqual([]);
    await d.synkEtterSletting(a);
    expect(await km()).toEqual([["2025-03-01", 10_000, "dokument"]]);
  });
  it("avviser km som ikke passer i historikken", async () => {
    const meta = (dokumentDato: string, verdi: number) => ({ tittel: null, leverandor: null, dokumentDato, km: verdi });
    await expect(d.sjekkDokumentKm(bilId, meta("2025-06-01", 9_000))).rejects.toThrow("lavere enn en tidligere");
    await expect(d.sjekkDokumentKm(bilId, meta("2025-01-01", 11_000))).rejects.toThrow("høyere enn en senere");
    await expect(d.sjekkDokumentKm(bilId, meta("2025-06-01", 12_000))).resolves.toBeUndefined();
  });
});
