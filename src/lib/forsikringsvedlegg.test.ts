/** Kjøres mot en migrert testdatabase (scripts/test-db.sh). ALDRI mot produksjon. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

const innlogget = vi.hoisted(() => ({ bruker: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth", async (original) => ({ ...(await original<typeof import("./auth")>()), hentBruker: async () => innlogget.bruker, krevBruker: async () => innlogget.bruker }));
process.env.UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), "bilhold-test-"));

const PDF = Buffer.from("%PDF-1.4\n%%EOF\n        ");

describe.skipIf(!process.env.TEST_DATABASE_URL)("vedlegg på forsikringsavtaler (database)", async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const t = await import("./tjenester");
  const f = await import("./forsikring-tjenester");
  const { lagreAvtale } = await import("@/app/(app)/biler/[id]/forsikring-actions");
  const { POST } = await import("@/app/api/opplasting/route");
  const [bruker] = await db.insert(s.appUser).values({ navn: "V", epost: `v-${Date.now()}@test.invalid`, passordHash: "x" }).returning();
  innlogget.bruker = bruker;
  const bil = (await t.opprettBil(bruker!.id, { regnr: "VV11111", merke: "Test", modell: "V", hentFraSvv: false })).bil.id;
  afterAll(async () => {
    await db.delete(s.vehicle).where(eq(s.vehicle.id, bil));
    await db.delete(s.appUser).where(eq(s.appUser.id, bruker!.id));
  });

  it("filen følger avtalen den ble lastet opp på, og overlever at avtalen slettes", async () => {
    const skjema = new FormData();
    for (const [k, v] of Object.entries({ vehicle_id: String(bil), selskap: "Gammel", fra: "2025-03-01" })) skjema.set(k, v);
    const avtaleId = (await lagreAvtale(null, skjema))!.data!.avtaleId!;

    const opp = new FormData();
    opp.set("vehicle_id", String(bil));
    opp.set("avtale_id", String(avtaleId));
    opp.set("fil", new File([PDF], "polise.pdf"));
    expect((await POST(new Request("http://test/api/opplasting", { method: "POST", body: opp }))).status).toBe(200);

    const vedlegg = async () => (await db.select().from(s.attachment).where(eq(s.attachment.vehicleId, bil))).map((a) => [a.originalnavn, a.dokumenttype, a.leverandor, a.dokumentDato, a.forsikringsavtaleId]);
    expect(await vedlegg()).toEqual([["polise.pdf", "forsikring", "Gammel", "2025-03-01", avtaleId]]);
    await f.opprettAvtale(bruker!.id, bil, { selskap: "Ny", fraDato: "2026-02-01" });
    expect((await vedlegg())[0]![4]).toBe(avtaleId);
    await f.slettAvtale(bruker!.id, bil, avtaleId);
    expect(await vedlegg()).toEqual([["polise.pdf", "forsikring", "Gammel", "2025-03-01", null]]);
  });
});
