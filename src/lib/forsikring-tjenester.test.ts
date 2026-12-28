/** Kjøres mot en migrert testdatabase (scripts/test-db.sh). ALDRI mot produksjon. */
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { iDag, leggTilDager, leggTilMnd } from "./dato";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

describe.skipIf(!process.env.TEST_DATABASE_URL)("forsikringsavtaler (database)", async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const t = await import("./tjenester");
  const f = await import("./forsikring-tjenester");
  const [bruker] = await db.insert(s.appUser).values({ navn: "F", epost: `f-${Date.now()}@test.invalid`, passordHash: "x" }).returning();
  const u = bruker!.id;
  let bil = 0;
  const alle = async () => (await db.select().from(s.forsikringsavtale).where(eq(s.forsikringsavtale.vehicleId, bil)).orderBy(s.forsikringsavtale.fraDato)).map((a) => [a.selskap, a.fraDato, a.tilDato]);
  const post = async (id: number) => (await db.select().from(s.gjentakendePost).where(eq(s.gjentakendePost.forsikringsavtaleId, id)))[0]!;

  beforeEach(async () => {
    if (bil) await db.delete(s.vehicle).where(eq(s.vehicle.id, bil));
    bil = (await t.opprettBil(u, { regnr: "FF11111", merke: "Test", modell: "F", hentFraSvv: false })).bil.id;
  });
  afterAll(async () => {
    await db.delete(s.vehicle).where(eq(s.vehicle.id, bil));
    await db.delete(s.appUser).where(eq(s.appUser.id, u));
  });

  it("ny avtale avslutter den løpende dagen før, og flyttes byttet følger slutten med", async () => {
    await f.opprettAvtale(u, bil, { selskap: "Gammel", fraDato: "2025-03-01", startKm: 100 });
    const ny = await f.opprettAvtale(u, bil, { selskap: "Ny", fraDato: "2026-02-01" });
    expect(await alle()).toEqual([["Gammel", "2025-03-01", "2026-01-31"], ["Ny", "2026-02-01", null]]);
    await f.endreAvtale(u, bil, ny.id, { fraDato: "2026-02-15" });
    expect(await alle()).toEqual([["Gammel", "2025-03-01", "2026-02-14"], ["Ny", "2026-02-15", null]]);
    await expect(f.endreAvtale(u, bil, ny.id, { fraDato: "2025-02-01" })).rejects.toThrow("etter at Gammel startet");
    await f.slettAvtale(u, bil, ny.id);
    expect(await alle()).toEqual([["Gammel", "2025-03-01", null]]);
  });

  it("tidligere avtaler kan legges inn i etterkant, men ikke oppå andre", async () => {
    await f.opprettAvtale(u, bil, { selskap: "B", fraDato: "2025-03-01" });
    await f.opprettAvtale(u, bil, { selskap: "A", fraDato: "2024-03-01" });
    expect(await alle()).toEqual([["A", "2024-03-01", "2025-02-28"], ["B", "2025-03-01", null]]);
    await expect(f.opprettAvtale(u, bil, { selskap: "X", fraDato: "2024-05-01", tilDato: "2024-06-01" })).rejects.toThrow("overlapper med A");
    await expect(f.opprettAvtale(u, bil, { selskap: "X", fraDato: "2025-03-01" })).rejects.toThrow("overlapper med B");
    await expect(f.opprettAvtale(u, bil, { selskap: "X" })).rejects.toThrow("Fra-dato");
    expect(await alle()).toHaveLength(2);
  });

  it("den faste kostnaden stopper ved byttet og starter for den nye avtalen", async () => {
    const idag = iDag();
    const bytte = leggTilDager(idag, 20);
    const kr = { premie: 1_200_000, betaling: "maanedlig" as const };
    const a = await f.opprettAvtale(u, bil, { selskap: "A", fraDato: leggTilMnd(idag, -3), ...kr });
    await f.settAvtaleSomFastKostnad(u, bil, a.id);
    const b = await f.opprettAvtale(u, bil, { selskap: "B", fraDato: bytte, ...kr });
    await f.settAvtaleSomFastKostnad(u, bil, b.id);
    // A sin post skulle startet ved fornyelsen, som er etter byttet
    expect(await post(a.id)).toMatchObject({ aktiv: false, sluttDato: leggTilDager(bytte, -1) });
    expect(await post(b.id)).toMatchObject({ aktiv: true, startDato: bytte, sluttDato: null, belop: 100_000, beskrivelse: "Forsikring B" });
    await f.endreAvtale(u, bil, b.id, { fraDato: leggTilDager(bytte, 5) });
    expect(await post(b.id)).toMatchObject({ startDato: leggTilDager(bytte, 5) });
    await f.slettAvtale(u, bil, b.id);
    expect(await post(a.id)).toMatchObject({ aktiv: true, sluttDato: null });
  });

  it("en post som er i gang beholder startdatoen når premien endres", async () => {
    const idag = iDag();
    const a = await f.opprettAvtale(u, bil, { selskap: "A", fraDato: idag, premie: 1_200_000, betaling: "maanedlig" });
    await f.settAvtaleSomFastKostnad(u, bil, a.id);
    await f.endreAvtale(u, bil, a.id, { premie: 2_400_000 });
    await f.settAvtaleSomFastKostnad(u, bil, a.id, leggTilDager(idag, 3));
    expect(await post(a.id)).toMatchObject({ startDato: idag, belop: 200_000 });
    expect(await db.select().from(s.entry).where(eq(s.entry.vehicleId, bil))).toHaveLength(1);
  });
});
