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
    expect(await post(a.id)).toMatchObject({ aktiv: true, startDato: leggTilMnd(idag, -3), sluttDato: leggTilDager(bytte, -1) });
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

  const foert = async () =>
    (await db.select().from(s.entry).where(eq(s.entry.vehicleId, bil)).orderBy(s.entry.dato, s.entry.kategori)).map((e) => [e.kategori, e.dato, e.belop]);
  const fra = leggTilMnd(iDag(), -2);
  const trekk = [fra, leggTilMnd(fra, 1), leggTilMnd(fra, 2)];
  const avtale = { selskap: "A", fraDato: fra, premie: 1_200_000, betaling: "maanedlig" as const };

  it("en avtale som er i gang føres fra avtalens start uten at noe må velges", async () => {
    await f.lagreAvtaleMedKostnad(u, bil, null, avtale);
    expect(await foert()).toEqual(trekk.map((d) => ["forsikring", d, 100_000]));
  });

  it("trekk som er ført for hånd, telles ikke to ganger", async () => {
    await db.insert(s.entry).values({ vehicleId: bil, dato: trekk[1]!, kategori: "forsikring", belop: 99_000 });
    await f.lagreAvtaleMedKostnad(u, bil, null, avtale);
    expect(await foert()).toEqual([["forsikring", trekk[1], 99_000], ["forsikring", trekk[2], 100_000]]);
  });

  it("avgiften skilles ut av premien, også for tidligere trekk, og kan endres og fjernes", async () => {
    const a = await f.lagreAvtaleMedKostnad(u, bil, null, avtale);
    await f.lagreAvtaleMedKostnad(u, bil, a.id, { tfaBelop: 30_000, tfaFrekvens: "maanedlig" });
    expect(await foert()).toEqual(trekk.flatMap((d) => [["forsikring", d, 70_000], ["aarsavgift", d, 30_000]]));
    await f.lagreAvtaleMedKostnad(u, bil, a.id, { tfaBelop: 240_000, tfaFrekvens: "aarlig" });
    expect(await foert()).toEqual(trekk.flatMap((d) => [["forsikring", d, 80_000], ["aarsavgift", d, 20_000]]));
    await f.lagreAvtaleMedKostnad(u, bil, a.id, { tfaIPremien: false });
    expect(await foert()).toEqual(trekk.flatMap((d) => [["forsikring", d, 100_000], ["aarsavgift", d, 20_000]]));
    await f.lagreAvtaleMedKostnad(u, bil, a.id, { tfaBelop: null, tfaFrekvens: null });
    expect(await foert()).toEqual(trekk.map((d) => ["forsikring", d, 100_000]));
  });

  it("ny premie gjelder bare kommende trekk", async () => {
    const a = await f.lagreAvtaleMedKostnad(u, bil, null, { ...avtale, tfaBelop: 30_000, tfaFrekvens: "maanedlig" });
    await f.lagreAvtaleMedKostnad(u, bil, a.id, { premie: 2_400_000 });
    expect(await foert()).toEqual(trekk.flatMap((d) => [["forsikring", d, 70_000], ["aarsavgift", d, 30_000]]));
    const poster = await db.select().from(s.gjentakendePost).where(eq(s.gjentakendePost.forsikringsavtaleId, a.id));
    expect(poster.map((p) => [p.kategori, p.belop]).sort()).toEqual([["aarsavgift", 30_000], ["forsikring", 170_000]]);
  });

  it("en kostnad på pause blir stående på pause, og et valg i skjemaet går foran", async () => {
    const a = await f.lagreAvtaleMedKostnad(u, bil, null, avtale, false);
    expect(await foert()).toEqual([]);
    await f.lagreAvtaleMedKostnad(u, bil, a.id, {}, true);
    await f.lagreAvtaleMedKostnad(u, bil, a.id, {}, false);
    await f.lagreAvtaleMedKostnad(u, bil, a.id, { premie: 2_400_000 });
    expect(await post(a.id)).toMatchObject({ aktiv: false, belop: 100_000 });
  });

  it("en solgt bil får ikke trekk etter salget", async () => {
    await db.update(s.vehicle).set({ salgsdato: trekk[1]! }).where(eq(s.vehicle.id, bil));
    await f.lagreAvtaleMedKostnad(u, bil, null, avtale);
    expect((await foert()).map((x) => x[1])).toEqual(trekk.slice(0, 2));
  });

  it("avgiften må ha måned eller år, og være lavere enn premien den er en del av", async () => {
    await expect(f.opprettAvtale(u, bil, { ...avtale, tfaBelop: 30_000 })).rejects.toThrow("per måned eller per år");
    await expect(f.opprettAvtale(u, bil, { ...avtale, tfaBelop: 300_000, tfaFrekvens: "maanedlig" })).rejects.toThrow("like høy som premien");
  });
});
