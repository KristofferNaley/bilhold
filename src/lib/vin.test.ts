/** Understellsnummer fra SVV. Databasedelen kjøres mot en migrert testdatabase (scripts/test-db.sh). ALDRI mot produksjon. */
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import eksempel from "./svv/__fixtures__/eksempel.json";
import { brukVinFraSvv, forsteKjoretoy, hentUttrekk } from "./svv/extract";
import type { KjoretoydataResponse } from "./svv/types";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("./svv/client", () => ({
  slaaOppRegnr: async (regnr: string) => ({ ok: true, regnr, snapshot: eksempel, uttrekk: hentUttrekk(forsteKjoretoy(eksempel as KjoretoydataResponse)!) }),
}));

const SVV_VIN = "WVWZZZAUZKW000001";
const EGET = "WVWZZZAUZKW000002";

describe("brukVinFraSvv", () => {
  it("fyller tomt felt og oppdaterer SVV-verdier, men beholder brukerens eget nummer", () => {
    expect(brukVinFraSvv(null, undefined)).toBe(true);
    expect(brukVinFraSvv(" ", "manuell")).toBe(true);
    expect(brukVinFraSvv(SVV_VIN, "svv")).toBe(true);
    expect(brukVinFraSvv(EGET, undefined)).toBe(false);
    expect(brukVinFraSvv(EGET, "manuell")).toBe(false);
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("understellsnummer på bilen (database)", async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const t = await import("./tjenester");
  const [bruker] = await db.insert(s.appUser).values({ navn: "V", epost: `v-${Date.now()}@test.invalid`, passordHash: "x" }).returning();
  const u = bruker!.id;
  const biler: number[] = [];
  const ny = async (vin?: string) => {
    const { bil } = await t.opprettBil(u, { regnr: "EB12345", hentFraSvv: true, godtaAvvik: true, vin });
    biler.push(bil.id);
    return bil;
  };
  afterAll(async () => {
    for (const id of biler) await db.delete(s.vehicle).where(eq(s.vehicle.id, id));
    await db.delete(s.appUser).where(eq(s.appUser.id, u));
  });

  it("fylles fra SVV når bilen opprettes, uten å erstatte et oppgitt nummer", async () => {
    const bil = await ny();
    expect([bil.vin, bil.feltKilder.vin?.kilde]).toEqual([SVV_VIN, "svv"]);
    expect((await ny(EGET)).vin).toBe(EGET);
  });

  it("et kort nummer fra SVV stopper ikke lagring, men et eget må ha gyldig form", async () => {
    const bil = await ny();
    const svv = { vin: { kilde: "svv" as const, tidspunkt: new Date().toISOString() } };
    expect((await t.endreBil(u, bil.id, { vin: "ab123", feltKilder: svv })).vin).toBe("AB123");
    const manuell = { vin: { kilde: "manuell" as const, tidspunkt: new Date().toISOString() } };
    await expect(t.endreBil(u, bil.id, { vin: "ab124", feltKilder: manuell })).rejects.toThrow("Understellsnummer");
    expect((await t.endreBil(u, bil.id, { vin: EGET, feltKilder: manuell })).vin).toBe(EGET);
  });
});
