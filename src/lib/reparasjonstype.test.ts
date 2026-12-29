/** Type på reparasjoner. Databasedelen kjøres mot en migrert testdatabase (scripts/test-db.sh). ALDRI mot produksjon. */
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { oppforingNavn } from "./format";
import { reparasjonstyperMedData, sok, type KostnadRad } from "./kostnader";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const rad = (id: number, o: Partial<KostnadRad>): KostnadRad => ({
  id, vehicleId: 1, kategori: "reparasjon", dato: "2026-01-01", datoPresisjon: "dag", belop: 100, verksted: null, notat: null, kilde: null, ...o,
});

describe("visning av reparasjonstype", () => {
  it("bruker typen som navn, men Reparasjon når den mangler eller er Annet", () => {
    expect(oppforingNavn({ kategori: "reparasjon", reparasjonstype: "bremser" })).toBe("Bremser");
    expect(oppforingNavn({ kategori: "reparasjon", reparasjonstype: "annet" })).toBe("Reparasjon");
    expect(oppforingNavn({ kategori: "reparasjon", reparasjonstype: null })).toBe("Reparasjon");
    expect(oppforingNavn({ kategori: "service" })).toBe("Service");
  });
  it("lister typene som er i bruk og finner dem i søk", () => {
    const rader = [rad(1, { reparasjonstype: "batteri_12v" }), rad(2, { reparasjonstype: "bremser" }), rad(3, {}), rad(4, { kategori: "service" })];
    expect(reparasjonstyperMedData(rader)).toEqual(["bremser", "batteri_12v"]);
    expect(sok(rader, "12v").map((r) => r.id)).toEqual([1]);
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("reparasjonstype (database)", async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const t = await import("./tjenester");
  const [bruker] = await db.insert(s.appUser).values({ navn: "R", epost: `r-${Date.now()}@test.invalid`, passordHash: "x" }).returning();
  const [bil] = await db.insert(s.vehicle).values({ regnr: "EB12345", merke: "Test", modell: "Bil" }).returning();
  const u = bruker!.id;
  await db.insert(s.vehicleMember).values({ vehicleId: bil!.id, userId: u, rolle: "eier" });
  afterAll(async () => {
    await db.delete(s.vehicle).where(eq(s.vehicle.id, bil!.id));
    await db.delete(s.appUser).where(eq(s.appUser.id, u));
  });
  const ny = (kategori: "reparasjon" | "service", reparasjonstype?: "bremser") =>
    t.registrerOppforing({ userId: u, vehicleId: bil!.id, dato: "2026-03-01", kategori, belop: 100_000, km: null, verksted: null, notat: null, reparasjonstype });

  it("lagres, beholdes ved andre endringer og kan tømmes", async () => {
    const { entry } = await ny("reparasjon", "bremser");
    expect(entry.reparasjonstype).toBe("bremser");
    expect((await t.endreOppforing(u, entry.id, { belop: 200_000 })).reparasjonstype).toBe("bremser");
    expect((await t.endreOppforing(u, entry.id, { reparasjonstype: null })).reparasjonstype).toBeNull();
  });
  it("fjernes når kategorien endres, og avvises på andre kategorier", async () => {
    const { entry } = await ny("reparasjon", "bremser");
    expect((await t.endreOppforing(u, entry.id, { kategori: "service" })).reparasjonstype).toBeNull();
    await expect(t.endreOppforing(u, entry.id, { reparasjonstype: "bremser" })).rejects.toThrow("Reparasjonstype");
    await expect(ny("service", "bremser")).rejects.toThrow("Reparasjonstype");
  });
  it("kommer tilbake når en slettet reparasjon gjenopprettes", async () => {
    const { entry } = await ny("reparasjon", "bremser");
    const { slettetId } = await t.slettOppforingMyk(u, entry.id);
    expect((await t.gjenopprettOppforing(u, slettetId)).reparasjonstype).toBe("bremser");
  });
  it("kan settes, filtreres på og importeres gjennom Bilhold-koblingen", async () => {
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
    const { lagMcpServer } = await import("./mcp/server");
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await lagMcpServer("http://test", u).connect(st);
    const klient = new Client({ name: "test", version: "1" });
    await klient.connect(ct);
    const kall = async (name: string, args: Record<string, unknown>) => {
      const r = (await klient.callTool({ name, arguments: { ...args, car_id: bil!.id } })) as { isError?: boolean; content: { text: string }[] };
      return r.isError ? { feil: r.content[0]!.text } : JSON.parse(r.content[0]!.text);
    };
    const e = await kall("add_entry", { date: "2026-04-01", category: "reparasjon", repair_type: "karosseri", amount_kr: 100 });
    expect(e.reparasjonstype).toBe("karosseri");
    expect((await kall("update_entry", { entry_id: e.entry_id, repair_type: "elektronikk" })).reparasjonstype).toBe("elektronikk");
    const liste = await kall("list_entries", { repair_type: "elektronikk" });
    expect(liste.oppforinger.map((o: { entry_id: number }) => o.entry_id)).toEqual([e.entry_id]);
    expect((await kall("add_entry", { date: "2026-04-02", category: "dekk", repair_type: "bremser", amount_kr: 100 })).feil).toContain("Reparasjonstype");

    const entries = [
      { date: "2026-05-01", category: "reparasjon", repair_type: "batteri_12v", amount_kr: 200 },
      { date: "2026-05-02", category: "service", repair_type: "bremser", amount_kr: 300 },
    ];
    const f = await kall("import_entries", { entries });
    expect(f.rader.map((r: { status: string }) => r.status)).toEqual(["ny", "feil"]);
    expect((await kall("import_entries", { entries, dry_run: false, confirm_token: f.confirm_token })).lagret).toBe(1);
    expect((await kall("list_entries", { repair_type: "batteri_12v" })).antall).toBe(1);
  });
});
