/** Integrasjonstest mot en migrert testdatabase (ALDRI produksjon). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("km ved kjøp og salg (database)", async () => {
  if (!url) return;
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const t = await import("./tjenester");
  const { hentBil } = await import("./data");
  const { sjekkDokumentKm } = await import("./dokumenter");
  let u = 0, bil = 0;

  const vist = async () => (await hentBil(bil, u, "2026-06-01"))!.avlesninger.map((a) => [a.dato, a.km, a.kilde]);
  const lagret = async () => (await db.select().from(s.odometerReading).where(eq(s.odometerReading.vehicleId, bil))).map((a) => a.km);

  beforeAll(async () => {
    u = (await db.insert(s.appUser).values({ navn: "km", epost: `km-${Date.now()}@test.invalid`, passordHash: "x" }).returning())[0]!.id;
    bil = (await t.opprettBil(u, { regnr: "TEST003", merke: "Test", modell: "Km", hentFraSvv: false, kjopsdato: "2025-01-01" })).bil.id;
  });
  afterAll(async () => {
    await db.delete(s.vehicle).where(eq(s.vehicle.id, bil));
    await db.delete(s.appUser).where(eq(s.appUser.id, u));
  });

  it("km lagt til på bilen etterpå vises som kjøpskontrakt, uten å lagres to steder", async () => {
    await t.endreBil(u, bil, { startKm: 10_000 });
    expect(await vist()).toEqual([["2025-01-01", 10_000, "kjop"]]);
    expect(await lagret()).toEqual([]);
    expect((await hentBil(bil, u, "2026-06-01"))!.okonomi.naaKm).toBe(10_000);
  });
  it("fjerner den gamle kopien når km ved kjøp rettes", async () => {
    await db.insert(s.odometerReading).values({ vehicleId: bil, dato: "2025-01-01", km: 10_000, kilde: "manuell" });
    expect(await vist()).toEqual([["2025-01-01", 10_000, "kjop"]]);
    await t.endreBil(u, bil, { startKm: 9_500 });
    expect(await vist()).toEqual([["2025-01-01", 9_500, "kjop"]]);
  });
  it("salg vises som salgskontrakt, og km beholdes når salget angres", async () => {
    await t.selgBil(u, bil, { dato: "2026-01-01", pris: 100, km: 20_000 });
    expect((await vist())[0]).toEqual(["2026-01-01", 20_000, "salg"]);
    await expect(t.registrerKm(u, bil, "2026-02-01", 19_000)).rejects.toThrow("forrige avlesning");
    await expect(sjekkDokumentKm(bil, { tittel: null, leverandor: null, dokumentDato: "2025-12-01", km: 21_000 })).rejects.toThrow("høyere enn en senere");
    await t.endreBil(u, bil, { salgsdato: null, avslutning: null, salgspris: null, sluttKm: null });
    expect((await vist())[0]).toEqual(["2026-01-01", 20_000, "manuell"]);
  });
  it("vraking med anslått km vises, men regnes ikke med. Et nytt tall er ikke et anslag", async () => {
    await t.selgBil(u, bil, { dato: "2026-03-01", pris: null, km: 25_000, kmAnslag: true, avslutning: "vraket" });
    const d = (await hentBil(bil, u, "2026-06-01"))!;
    expect(d.avlesninger[0]).toMatchObject({ km: 25_000, kilde: "vraking", anslag: true });
    expect(d.okonomi.naaKm).toBe(20_000);
    expect((await t.endreBil(u, bil, { sluttKm: 25_400 })).sluttKmAnslag).toBe(false);
  });
});
