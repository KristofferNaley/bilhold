/** Databasedelen kjøres mot en migrert testdatabase (scripts/test-db.sh). ALDRI mot produksjon. */
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const medDb = !!process.env.TEST_DATABASE_URL;
if (!medDb) process.env.DATABASE_URL ??= "postgres://ingen:ingen@127.0.0.1:1/ingen";
const { erVarseltid, kmVarselBekreftelse, lagKmVarsel, sendKmVarsler } = await import("./km-varsel");
const { gyldigEndepunkt } = await import("./push");

describe("km-varsel", () => {
  it("sendes fra kl. 9 norsk tid, 1. til 5. i måneden", () => {
    expect(erVarseltid(new Date("2027-01-01T07:59:00Z"))).toBe(false); // 08:59 vintertid
    expect(erVarseltid(new Date("2027-01-01T08:00:00Z"))).toBe(true);
    expect(erVarseltid(new Date("2027-07-01T07:00:00Z"))).toBe(true); // 09:00 sommertid
    expect(erVarseltid(new Date("2027-01-05T12:00:00Z"))).toBe(true);
    expect(erVarseltid(new Date("2027-01-06T12:00:00Z"))).toBe(false);
    expect(erVarseltid(new Date("2027-01-31T23:30:00Z"))).toBe(false); // 00:30 den 1. i Norge
  });
  it("nevner måneden som var, og åpner riktig bil", () => {
    expect(lagKmVarsel([{ id: 7, navn: "Testbil" }], "2027-01-01")).toMatchObject({ tekst: "Legg inn km for Testbil, så blir desember riktig.", sti: "/registrer?bil=7" });
    expect(lagKmVarsel([{ id: 1, navn: "A" }, { id: 2, navn: "B" }, { id: 3, navn: "C" }], "2027-03-02")).toMatchObject({ tekst: "Legg inn km for A, B og C, så blir februar riktig.", sti: "/registrer" });
    expect(kmVarselBekreftelse("2026-12-29").tekst).toContain("1. januar");
  });
  it("sender bare til kjente varslingstjenester", () => {
    for (const ok of ["https://web.push.apple.com/abc", "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x"]) expect(gyldigEndepunkt(ok)).toBe(true);
    for (const nei of ["http://web.push.apple.com/x", "https://localhost/x", "https://evilpush.apple.com.example.no/x", "https://web.push.apple.com:8443/x", "https://xpush.apple.com/", "tull"]) expect(gyldigEndepunkt(nei)).toBe(false);
  });
});

describe.skipIf(!medDb)("km-varsel (database)", async () => {
  if (!medDb) return;
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const t = await import("./tjenester");
  const push = await import("./push");
  const [bruker] = await db.insert(s.appUser).values({ navn: "V", epost: `v-${Date.now()}@test.invalid`, passordHash: "x" }).returning();
  const u = bruker!.id;
  const abonnement = (n: string) => ({ endpoint: `https://web.push.apple.com/${n}`, keys: { p256dh: "A".repeat(87), auth: "B".repeat(22) } });
  const naa = new Date("2027-02-01T09:00:00Z");
  let bil = 0;
  const maaned = async () => (await db.select().from(s.appUser).where(eq(s.appUser.id, u)))[0]!.kmVarselMaaned;

  beforeEach(async () => {
    if (bil) await db.delete(s.vehicle).where(eq(s.vehicle.id, bil));
    await db.delete(s.pushAbonnement).where(eq(s.pushAbonnement.userId, u));
    await db.update(s.appUser).set({ kmVarselMaaned: null }).where(eq(s.appUser.id, u));
    bil = (await t.opprettBil(u, { regnr: "VV11111", merke: "Test", modell: "V", hentFraSvv: false })).bil.id;
  });
  afterAll(async () => {
    await db.delete(s.vehicle).where(eq(s.vehicle.id, bil));
    await db.delete(s.appUser).where(eq(s.appUser.id, u));
  });

  it("sender én gang i måneden, til alle enhetene", async () => {
    const send = vi.fn(async () => "sendt" as const);
    expect(await sendKmVarsler(naa, send)).toBe(0); // ikke slått på
    expect(await maaned()).toBeNull();
    await push.lagreAbonnement(u, abonnement("a"));
    await push.lagreAbonnement(u, abonnement("b"));
    expect(await Promise.all([sendKmVarsler(naa, send), sendKmVarsler(naa, send)]).then((r) => r[0]! + r[1]!)).toBe(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(await sendKmVarsler(new Date("2027-02-02T09:00:00Z"), send)).toBe(0);
    expect(await sendKmVarsler(new Date("2027-03-01T09:00:00Z"), send)).toBe(1);
  });
  it("er stille når km nettopp er lagt inn, eller bilen er solgt", async () => {
    const send = vi.fn(async () => "sendt" as const);
    await push.lagreAbonnement(u, abonnement("a"));
    await db.insert(s.odometerReading).values({ vehicleId: bil, dato: "2027-01-31", km: 100, kilde: "manuell" });
    expect(await sendKmVarsler(naa, send)).toBe(0);
    await db.update(s.vehicle).set({ salgsdato: "2027-02-15" }).where(eq(s.vehicle.id, bil));
    expect(await sendKmVarsler(new Date("2027-03-01T09:00:00Z"), send)).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });
  it("prøver igjen neste time ved feil", async () => {
    await push.lagreAbonnement(u, abonnement("a"));
    expect(await sendKmVarsler(naa, async () => "feil")).toBe(0);
    expect(await sendKmVarsler(new Date("2027-02-01T10:00:00Z"), async () => "sendt")).toBe(1);
  });
  it("lager ett nøkkelpar, lagret kryptert", async () => {
    const [a, b] = await Promise.all([push.hentVapid(), push.hentVapid()]);
    expect(a).toEqual(b);
    const [r] = await db.select().from(s.innstilling).where(eq(s.innstilling.nokkel, "vapid"));
    expect(r!.verdi).not.toContain(a.privateKey);
  });
  it("avviser abonnement mot ukjent adresse", async () => {
    await expect(push.lagreAbonnement(u, { ...abonnement("a"), endpoint: "https://10.0.0.1/x" })).rejects.toThrow("ikke støtter");
  });
});
