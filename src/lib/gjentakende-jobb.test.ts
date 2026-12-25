/**
 * Integrasjonstest mot en ekte Postgres. Kjøres bare når TEST_DATABASE_URL peker på en database
 * som er migrert (bruk ALDRI produksjonsdatabasen: testen oppretter og sletter egne rader).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, inArray } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import { genererGjentakende } from "./gjentakende-jobb";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("genererGjentakende (database)", () => {
  const pool = new Pool({ connectionString: url, max: 2 });
  const db = drizzle({ client: pool, schema });
  let bilId = 0;
  let postId = 0;

  beforeAll(async () => {
    const [b] = await db.insert(schema.vehicle).values({ regnr: "TEST001", merke: "Test", modell: "Gjentakende" }).returning();
    bilId = b!.id;
    const [p] = await db
      .insert(schema.gjentakendePost)
      .values({ vehicleId: bilId, kategori: "forsikring", belop: 150_000, frekvens: "maanedlig", startDato: "2026-10-01", beskrivelse: "Testforsikring" })
      .returning();
    postId = p!.id;
  });
  afterAll(async () => {
    await db.delete(schema.vehicle).where(eq(schema.vehicle.id, bilId)); // cascade tar posten og oppføringene
    await pool.end();
  });

  const antall = async () => (await db.select().from(schema.entry).where(eq(schema.entry.gjentakendePostId, postId))).length;

  it("lager en oppføring per periode, og ingen duplikater ved kjøring to ganger samme dag", async () => {
    const a = await genererGjentakende("2026-12-20", db);
    expect(a.opprettet).toBeGreaterThanOrEqual(3);
    expect(await antall()).toBe(3); // 1.10, 1.11, 1.12
    const b = await genererGjentakende("2026-12-20", db);
    expect(b.opprettet).toBe(0);
    expect(await antall()).toBe(3);
  });
  it("lager ikke på nytt en oppføring brukeren har slettet", async () => {
    await db.delete(schema.entry).where(and(eq(schema.entry.gjentakendePostId, postId), eq(schema.entry.gjentakendePeriode, "2026-11-01")));
    expect(await antall()).toBe(2);
    await genererGjentakende("2026-12-20", db);
    expect(await antall()).toBe(2);
    // Gjenopprett for de følgende testene
    await db.insert(schema.entry).values({ vehicleId: bilId, dato: "2026-11-01", kategori: "forsikring", belop: 150_000, kilde: "gjentakende", gjentakendePostId: postId, gjentakendePeriode: "2026-11-01" });
  });
  it("lager bare den nye perioden når en ny måned starter", async () => {
    await genererGjentakende("2027-01-01", db);
    expect(await antall()).toBe(4);
  });
  it("stopper ved sluttdato og for inaktive poster", async () => {
    await db.update(schema.gjentakendePost).set({ sluttDato: "2027-01-31" }).where(eq(schema.gjentakendePost.id, postId));
    await genererGjentakende("2027-06-01", db);
    expect(await antall()).toBe(4);
    await db.update(schema.gjentakendePost).set({ sluttDato: null, aktiv: false }).where(eq(schema.gjentakendePost.id, postId));
    await genererGjentakende("2027-06-01", db);
    expect(await antall()).toBe(4);
  });
  it("hopper over biler som er slettet", async () => {
    await db.update(schema.gjentakendePost).set({ aktiv: true }).where(eq(schema.gjentakendePost.id, postId));
    await db.update(schema.vehicle).set({ slettet: new Date() }).where(eq(schema.vehicle.id, bilId));
    await genererGjentakende("2027-06-01", db);
    expect(await antall()).toBe(4);
    await db.update(schema.vehicle).set({ slettet: null }).where(and(eq(schema.vehicle.id, bilId)));
  });
  it("hver oppføring har riktig kategori, beløp og dato", async () => {
    const rader = await db.select().from(schema.entry).where(and(eq(schema.entry.gjentakendePostId, postId), inArray(schema.entry.dato, ["2026-10-01", "2026-11-01"])));
    expect(rader).toHaveLength(2);
    for (const r of rader) expect(r).toMatchObject({ kategori: "forsikring", belop: 150_000, vehicleId: bilId, kilde: "gjentakende" });
  });
});
