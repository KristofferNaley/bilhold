/**
 * Bruker A skal ikke nå bruker Bs biler, oppføringer eller dokumenter, verken i web, filruter eller MCP.
 * Kjøres mot en migrert testdatabase (scripts/test-db.sh). ALDRI mot produksjon.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AppUser } from "@/db/schema";

const url = process.env.TEST_DATABASE_URL;
const innlogget = vi.hoisted(() => ({ bruker: null as unknown }));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (til: string) => {
    throw new Error(`REDIRECT ${til}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("./auth")>()),
  hentBruker: async () => innlogget.bruker,
  krevBruker: async () => innlogget.bruker,
  krevAdmin: async () => {
    if (!(innlogget.bruker as AppUser).erAdmin) throw new Error("REDIRECT /");
    return innlogget.bruker;
  },
}));

// uploads.ts leser UPLOAD_DIR ved import
process.env.UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), "bilhold-test-"));

const HEMMELIG = "HEMMELIGB";
const skjema = (felt: Record<string, string | number>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(felt)) f.set(k, String(v));
  return f;
};
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWwVFgAAAABJRU5ErkJggg==", "base64");

describe.skipIf(!url)("isolasjon mellom brukere (database)", async () => {
  if (!url) return;
  const { db } = await import("@/db");
  const s = await import("@/db/schema");
  const t = await import("./tjenester");
  const okonomi = await import("./okonomi-tjenester");
  const forsikring = await import("./forsikring-tjenester");
  const dok = await import("./dokumenter");
  const { lagreFil, validerFil, filFinnes } = await import("./uploads");

  let A: AppUser, B: AppUser;
  let bilA = 0, bilB = 0, oppf = 0, vedlegg = 0, post = 0, paaminnelse = 0, verdi = 0, km = 0, slettet = 0, kandidat = 0, avtale = 0;
  let filsti = "";

  const nyBruker = async (navn: string) =>
    (await db.insert(s.appUser).values({ navn, epost: `${navn}-${Date.now()}@test.invalid`, passordHash: "x" }).returning())[0]!;

  /** Alt som tilhører B, for å kontrollere at ingenting er endret. */
  const tilstand = async () =>
    JSON.stringify(
      await Promise.all([
        db.select().from(s.vehicle).where(eq(s.vehicle.id, bilB)),
        db.select().from(s.vehicleMember).where(eq(s.vehicleMember.vehicleId, bilB)),
        ...[s.entry, s.attachment, s.odometerReading, s.valuation, s.reminder, s.gjentakendePost, s.importLogg, s.slettetOppforing, s.opplastingslenke, s.forsikringsavtale].map((tab) =>
          db.select().from(tab).where(eq(tab.vehicleId, bilB)).orderBy(tab.id),
        ),
        db.select().from(s.kandidat).where(eq(s.kandidat.userId, B.id)),
      ]),
    );

  beforeAll(async () => {
    A = await nyBruker("a");
    B = await nyBruker("b");
    bilA = (await t.opprettBil(A.id, { regnr: "AA11111", merke: "Testmerke", modell: "Aas", hentFraSvv: false })).bil.id;
    bilB = (await t.opprettBil(B.id, { regnr: "BB99999", merke: `${HEMMELIG}merke`, modell: `${HEMMELIG}modell`, hentFraSvv: false })).bil.id;
    const ny = { userId: B.id, vehicleId: bilB, datoPresisjon: "dag" as const, kategori: "service" as const, belop: 123_400, km: null, verksted: `${HEMMELIG}verksted`, notat: `${HEMMELIG}notat`, kilde: null };
    oppf = (await t.registrerOppforing({ ...ny, dato: "2026-03-01" })).entry.id;
    const bort = (await t.registrerOppforing({ ...ny, dato: "2026-04-01" })).entry.id;
    await t.slettOppforingMyk(B.id, bort);
    slettet = (await db.select().from(s.slettetOppforing).where(eq(s.slettetOppforing.vehicleId, bilB)))[0]!.id;
    const a = await lagreFil(await validerFil(new File([PNG], `${HEMMELIG}.png`)), bilB, oppf);
    vedlegg = a.id;
    filsti = a.filsti;
    await t.registrerKm(B.id, bilB, "2026-05-01", 5000);
    km = (await db.select().from(s.odometerReading).where(eq(s.odometerReading.vehicleId, bilB)))[0]!.id;
    await t.registrerVerdivurdering(B.id, bilB, "2026-05-01", 10_000_000, HEMMELIG);
    verdi = (await db.select().from(s.valuation).where(eq(s.valuation.vehicleId, bilB)))[0]!.id;
    await t.registrerPaaminnelse(B.id, { vehicleId: bilB, type: `${HEMMELIG}frist`, intervallKm: null, intervallMnd: 12, sistUtfortDato: "2025-01-01", sistUtfortKm: null });
    paaminnelse = (await db.select().from(s.reminder).where(eq(s.reminder.vehicleId, bilB)))[0]!.id;
    await okonomi.opprettPost(B.id, { vehicleId: bilB, kategori: "forsikring", beskrivelse: `${HEMMELIG}post`, belop: 100_000, frekvens: "aarlig", startDato: "2027-01-01", sluttDato: null });
    post = (await db.select().from(s.gjentakendePost).where(eq(s.gjentakendePost.vehicleId, bilB)))[0]!.id;
    avtale = (await forsikring.opprettAvtale(B.id, bilB, { selskap: `${HEMMELIG}selskap`, fraDato: "2026-01-01" })).id;
    await okonomi.opprettKandidat(B.id, { navn: `${HEMMELIG}kandidat`, pris: 1 });
    kandidat = (await db.select().from(s.kandidat).where(eq(s.kandidat.userId, B.id)))[0]!.id;
  });

  afterAll(async () => {
    await db.delete(s.vehicle).where(inArray(s.vehicle.id, [bilA, bilB]));
    await db.delete(s.appUser).where(inArray(s.appUser.id, [A.id, B.id]));
  });

  it("MCP: hvert verktøy, kalt av A med Bs id-er, gir ingenting og endrer ingenting", async () => {
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
    const { lagMcpServer } = await import("./mcp/server");
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await lagMcpServer("http://test", A.id).connect(st);
    const klient = new Client({ name: "test", version: "1" });
    await klient.connect(ct);

    const rad = { date: "2026-06-01", category: "service", amount_kr: 100 };
    // null = verktøyet tar ingen id; da skal svaret bare inneholde As egne data
    const angrep: Record<string, Record<string, unknown>[]> = {
      list_cars: [{}],
      compare_cars: [{}],
      get_timeline: [{}],
      get_attention_list: [{}],
      svv_lookup: [{ regnr: "BB99999" }],
      add_car: [{ regnr: "CC22222", make: "Test", model: "Egen", fetch_from_svv: false }],
      add_candidate: [{ name: "Egen", price_kr: 1 }],
      get_car: [{ car_id: bilB }],
      list_entries: [{ car_id: bilB }],
      list_documents: [{ car_id: bilB }],
      read_document: [{ document_id: vedlegg }],
      add_entry: [{ car_id: bilB, ...rad }],
      import_entries: [{ car_id: bilB, entries: [rad] }],
      add_odometer: [{ car_id: bilB, km: 9999 }],
      add_valuation: [{ car_id: bilB, value_kr: 1 }],
      add_reminder: [{ car_id: bilB, type: "dekk", interval_months: 6 }],
      update_car: [{ car_id: bilB, nickname: "tatt" }, { car_id: bilB, insurance_company: "tatt" }],
      sell_car: [{ car_id: bilB, date: "2026-06-01", price_kr: 1 }],
      scrap_car: [{ car_id: bilB, date: "2026-06-01" }],
      update_entry: [{ entry_id: oppf, amount_kr: 1 }],
      delete_entry: [{ entry_id: oppf, confirm: true }],
      restore_entry: [{ deleted_id: slettet }],
      list_deleted_entries: [{ car_id: bilB }],
      create_upload_link: [{ car_id: bilB }, { car_id: bilA, entry_id: oppf }],
      set_document_type: [{ document_id: vedlegg, document_type: "faktura" }],
      update_document: [{ document_id: vedlegg, name: "tatt" }],
      upsert_recurring: [{ car_id: bilB, recurring_id: post, amount_kr: 1 }, { car_id: bilA, recurring_id: post, amount_kr: 1 }],
      upsert_insurance: [{ car_id: bilB, start_date: "2026-06-01" }, { car_id: bilB, insurance_id: avtale, insurance_company: "tatt" }, { car_id: bilA, insurance_id: avtale, insurance_company: "tatt" }],
      add_charging: [{ car_id: bilB, date: "2026-06-01", kwh: 1, amount_kr: 1, location: "hjemme" }],
    };
    const uten = ["list_cars", "compare_cars", "get_timeline", "get_attention_list", "svv_lookup", "add_car", "add_candidate"];

    // Et nytt verktøy må få sitt eget angrep her
    const { tools } = await klient.listTools();
    expect(tools.map((v) => v.name).sort()).toEqual(Object.keys(angrep).sort());

    const for_ = await tilstand();
    for (const [name, kall] of Object.entries(angrep)) {
      for (const args of kall) {
        const r = await klient.callTool({ name, arguments: args });
        expect(JSON.stringify(r), name).not.toContain(HEMMELIG);
        if (name === "svv_lookup") continue;
        if (!uten.includes(name)) expect(r.isError, `${name} ${JSON.stringify(args)}`).toBe(true);
      }
    }
    expect(await tilstand()).toBe(for_);
    await klient.close();
    // Hvert kall skal stå i loggen med verktøynavnet, men uten argumentene
    const { hentHendelser } = await import("./logg");
    const logg = await hentHendelser("mcp", 200);
    expect(new Set(logg.map((h) => h.detalj))).toEqual(new Set(Object.keys(angrep)));
    expect(JSON.stringify(logg)).not.toContain(HEMMELIG);
  });

  it("web: As skjemahandlinger med Bs id-er endrer ingenting", async () => {
    const bil = await import("@/app/(app)/biler/[id]/actions");
    const biler = await import("@/app/(app)/biler/actions");
    const modal = await import("@/app/(app)/biler/[id]/modal-actions");
    const oko = await import("@/app/(app)/biler/[id]/okonomi-actions");
    const opp = await import("@/app/(app)/oppforing/actions");
    const sml = await import("@/app/(app)/sammenligning/actions");
    const konto = await import("@/app/(app)/konto/actions");
    innlogget.bruker = A;
    const for_ = await tilstand();
    // Handlingene svarer med feil, redirect eller ingenting; det avgjørende er at Bs data står urørt
    const prov = (p: Promise<unknown>) => p.catch(() => {});
    const felt = { vehicle_id: bilB, id: bilB, attachment_id: vedlegg, aktiv: 0, post_id: post, dato: "2026-06-01", date: "2026-06-01", km: 9999, verdi: 1, belop: 1, aar: 2026, kwh: 1, sted: "hjemme", type: "solgt", pris: 1, kategori: "service", frekvens: "aarlig", start_dato: "2026-01-01", regnr: "XX00000", merke: "x", modell: "x", status: "aktiv", intervall_mnd: 1 };
    for (const h of [bil.settHovedbilde, bil.fjernHovedbilde, bil.slettVedlegg, biler.slettBil, modal.angreAvslutning, oko.settPostAktiv, oko.fjernPost, konto.gjenopprettBilAction]) await prov(h(skjema(felt)));
    await prov(bil.lagreDokumentAction(skjema({ ...felt, tittel: "tatt" })));
    for (const h of [bil.lagreVerdivurdering, bil.lagreKmAvlesning, bil.lagrePaaminnelse, biler.lagreBil, biler.oppdaterFraSvv, modal.lagreBilModal, modal.slettBilModal, modal.avsluttBil, oko.lagreLading, oko.lagrePost]) await prov(h(null, skjema(felt)));
    await prov(bil.slettVerdivurdering(skjema({ vehicle_id: bilA, id: verdi })));
    await prov(bil.slettKmAvlesning(skjema({ vehicle_id: bilA, id: km })));
    await prov(bil.settPaaminnelseAktiv(skjema({ vehicle_id: bilA, id: paaminnelse, aktiv: 0 })));
    await prov(bil.slettPaaminnelse(skjema({ vehicle_id: bilA, id: paaminnelse })));
    await prov(bil.lagrePaaminnelse(null, skjema({ vehicle_id: bilA, id: paaminnelse, type: "tatt", intervall_mnd: 1 })));
    await prov(bil.settHovedbilde(skjema({ vehicle_id: bilA, attachment_id: vedlegg })));
    await prov(opp.lagreOppforing(null, skjema({ id: oppf, kategori: "service", dato: "2026-06-01", belop: 1 })));
    await prov(opp.slettOppforingAction(skjema({ id: oppf })));
    await prov(opp.gjenopprettAction(skjema({ id: slettet })));
    await prov(opp.lagreOppforing(null, skjema({ vehicle_id: bilA, kategori: "service", dato: "2026-06-01", belop: 1, utfort: paaminnelse })));
    const fors = await import("@/app/(app)/biler/[id]/forsikring-actions");
    for (const vehicle_id of [bilA, bilB]) {
      await prov(fors.lagreAvtale(null, skjema({ vehicle_id, avtale_id: avtale, selskap: "tatt", fra: "2026-02-01" })));
      await prov(fors.slettAvtaleAction(null, skjema({ vehicle_id, avtale_id: avtale })));
    }
    await prov(fors.lagreAvtale(null, skjema({ vehicle_id: bilB, selskap: "tatt", fra: "2027-02-01" })));
    await prov(sml.fjernKandidat(skjema({ id: kandidat })));
    expect(await tilstand()).toBe(for_);
  });

  it("web: sidene for Bs bil og oppføring gir 404 for A", async () => {
    innlogget.bruker = A;
    const sider = [
      [await import("@/app/(app)/biler/[id]/page"), bilB],
      [await import("@/app/(app)/biler/[id]/historikk/page"), bilB],
      [await import("@/app/(app)/oppforing/[id]/rediger/page"), oppf],
    ] as const;
    for (const [side, id] of sider) {
      const vis = side.default as (p: unknown) => Promise<unknown>;
      await expect(vis({ params: Promise.resolve({ id: String(id) }), searchParams: Promise.resolve({}) })).rejects.toThrow("NOT_FOUND");
    }
  });

  it("filer: A får 404 på Bs vedlegg og kan ikke laste opp til Bs bil", async () => {
    const { GET } = await import("@/app/api/filer/[id]/route");
    const { POST } = await import("@/app/api/opplasting/route");
    const hent = () => GET(new Request("http://test/api/filer/1"), { params: Promise.resolve({ id: String(vedlegg) }) });
    const last = (felt: Record<string, string | number>) => {
      const f = skjema(felt);
      f.set("fil", new File([PNG], "a.png"));
      return POST(new Request("http://test/api/opplasting", { method: "POST", body: f }));
    };
    innlogget.bruker = A;
    const for_ = await tilstand();
    expect((await hent()).status).toBe(404);
    expect((await last({ vehicle_id: bilB })).status).toBe(400);
    expect((await last({ vehicle_id: bilA, entry_id: oppf })).status).toBe(400);
    expect((await last({ vehicle_id: bilA, avtale_id: avtale })).status).toBe(400);
    expect((await last({ vehicle_id: bilB, avtale_id: avtale })).status).toBe(400);
    expect(await tilstand()).toBe(for_);
    innlogget.bruker = B;
    expect((await hent()).status).toBe(200);
  });

  it("historikk som PDF: A får 404 på Bs bil, og kan ikke ta med Bs vedlegg i sin egen", async () => {
    const { GET } = await import("@/app/api/historikk/[id]/route");
    const hent = (id: number) => GET(new Request(`http://test/api/historikk/${id}?vedlegg=${vedlegg}`), { params: Promise.resolve({ id: String(id) }) });
    const sider = async (r: Response) => (await (await import("@cantoo/pdf-lib")).PDFDocument.load(await r.arrayBuffer())).getPageCount();
    innlogget.bruker = A;
    expect((await hent(bilB)).status).toBe(404);
    expect(await sider(await hent(bilA))).toBe(1);
    innlogget.bruker = B;
    const r = await hent(bilB);
    expect(r.headers.get("Content-Disposition")).toMatch(/^attachment; filename="Bilhold historikk - BB99999 - \d{4}-\d\d-\d\d\.pdf"/);
    expect(await sider(r)).toBe(2);
  });

  it("eksporten inneholder bare egne data", async () => {
    const { eksportData } = await import("./eksport");
    expect(JSON.stringify(await eksportData(A.id))).not.toContain(HEMMELIG);
    const b = await eksportData(B.id);
    expect(b.biler).toHaveLength(1);
    expect(b.vedlegg).toHaveLength(1);
    expect(b.forsikringsavtaler).toHaveLength(1);
    expect(JSON.stringify(b)).not.toContain("passordHash");
    const { GET } = await import("@/app/api/eksport/route");
    innlogget.bruker = B;
    const { unzipSync } = await import("fflate");
    const zip = unzipSync(new Uint8Array(await (await GET()).arrayBuffer()));
    expect(Object.keys(zip).sort()).toEqual(["data.json", `filer/${filsti}`]);
    expect(Buffer.from(zip[`filer/${filsti}`]!).length).toBeGreaterThan(0);
  });

  it("opplastingslenken slutter å virke når brukeren deaktiveres eller bilen slettes", async () => {
    const { token } = await dok.lagOpplastingslenke(B.id, bilB);
    const virker = async () => (await dok.hentOpplastingslenke(token)) != null;
    expect(await virker()).toBe(true);
    await db.update(s.appUser).set({ aktiv: false }).where(eq(s.appUser.id, B.id));
    expect(await virker()).toBe(false);
    await db.update(s.appUser).set({ aktiv: true }).where(eq(s.appUser.id, B.id));
    await t.slettBilMyk(B.id, bilB);
    expect(await virker()).toBe(false);
    await t.gjenopprettBil(B.id, bilB);
    expect(await virker()).toBe(true);
  });

  it("vanlig bruker kan ikke bruke noen admin-handling", async () => {
    const admin = await import("@/app/admin/actions");
    innlogget.bruker = A;
    // Alle eksporter tas med, så en ny handling uten sjekk får testen til å feile
    const handlinger = Object.entries(admin) as [string, (...a: unknown[]) => Promise<unknown>][];
    expect(handlinger.length).toBeGreaterThanOrEqual(7);
    const felt = skjema({ id: B.id, bruker_id: B.id, svv_nokkel: "abcdefgh12" });
    const forB = await tilstand();
    for (const [navn, h] of handlinger) {
      const kall = h.length === 2 ? h(null, felt) : h(navn === "testSvvAction" ? null : felt);
      await expect(kall, navn).rejects.toThrow("REDIRECT /");
    }
    expect(await tilstand()).toBe(forB);
  });

  it("vanlig bruker kommer ikke inn på noen side under /admin", async () => {
    const { readdirSync } = await import("node:fs");
    const rot = new URL("../app/admin", import.meta.url).pathname;
    const sider = (readdirSync(rot, { recursive: true }) as string[]).filter((f) => f.endsWith("page.tsx") || f.endsWith("layout.tsx"));
    expect(sider.length).toBeGreaterThanOrEqual(5);
    innlogget.bruker = A;
    for (const f of sider) {
      const side = await import(/* @vite-ignore */ path.join(rot, f));
      await expect(side.default({ children: null }), f).rejects.toThrow("REDIRECT /");
    }
  });

  it("Min konto viser og kobler fra bare egne tilkoblinger", async () => {
    const [k] = await db.insert(s.oauthClient).values({ id: `test-${Date.now()}`, navn: `${HEMMELIG}klient`, redirectUris: [] }).returning();
    const om = new Date(Date.now() + 3_600_000);
    await db.insert(s.oauthToken).values({ clientId: k!.id, userId: B.id, accessHash: `a-${k!.id}`, accessUtloper: om, refreshHash: `r-${k!.id}`, refreshUtloper: om });
    const { hentTilkoblinger } = await import("./konto");
    expect(await hentTilkoblinger(A.id)).toEqual([]);
    const { kobleFra } = await import("@/app/(app)/konto/actions");
    innlogget.bruker = A;
    await kobleFra(skjema({ id: k!.id }));
    expect(await hentTilkoblinger(B.id)).toHaveLength(1);
    const { kobleFraAdmin } = await import("@/app/admin/actions");
    innlogget.bruker = { ...A, erAdmin: true };
    await kobleFraAdmin(skjema({ id: k!.id, bruker_id: B.id }));
    expect(await hentTilkoblinger(B.id)).toEqual([]);
    innlogget.bruker = A;
  });

  it("sletting fjerner brukerens data og filer, lar andres stå, og gjenåpner ikke invitasjonen", async () => {
    const { slettBruker } = await import("./slett-bruker");
    const br = await import("./brukere");
    const admin = { ...A, erAdmin: true };
    const token = await br.lagInvitasjon(admin, "C");
    const C = await br.brukInvitasjon(token, { navn: "C", epost: `c-${Date.now()}@test.invalid`, passord: "langt-nok-passord" });
    const bilC = (await t.opprettBil(C.id, { regnr: "CC33333", merke: "Test", modell: "C", hentFraSvv: false })).bil.id;
    const fil = await lagreFil(await validerFil(new File([PNG], "c.png")), bilC, null);
    // En bil med to eiere skal overleve
    const delt = (await t.opprettBil(C.id, { regnr: "DD44444", merke: "Test", modell: "Delt", hentFraSvv: false })).bil.id;
    await db.insert(s.vehicleMember).values({ vehicleId: delt, userId: A.id, rolle: "eier" });
    const forB = await tilstand();

    await expect(slettBruker(admin, A.id)).rejects.toThrow("deg selv");
    await slettBruker(admin, C.id);

    expect(await db.select().from(s.appUser).where(eq(s.appUser.id, C.id))).toEqual([]);
    expect(await db.select().from(s.vehicle).where(eq(s.vehicle.id, bilC))).toEqual([]);
    expect(await filFinnes(fil.filsti)).toBeNull();
    expect(await db.select().from(s.vehicle).where(eq(s.vehicle.id, delt))).toHaveLength(1);
    expect(await filFinnes(filsti)).not.toBeNull();
    expect(await tilstand()).toBe(forB);
    expect(await br.gyldigInvitasjon(token)).toBeNull();
    await db.delete(s.vehicle).where(eq(s.vehicle.id, delt));
  });

  it("brukt invitasjon forblir brukt selv om brukerraden forsvinner", async () => {
    const br = await import("./brukere");
    const token = await br.lagInvitasjon(A, null);
    const u = await br.brukInvitasjon(token, { navn: "E", epost: `e-${Date.now()}@test.invalid`, passord: "langt-nok-passord" });
    await db.delete(s.appUser).where(eq(s.appUser.id, u.id));
    expect(await br.gyldigInvitasjon(token)).toBeNull();
  });

  it("siste administrator kan ikke slettes", async () => {
    const { slettBruker } = await import("./slett-bruker");
    const andre = await db.select().from(s.appUser).where(eq(s.appUser.erAdmin, true));
    for (const x of andre) await db.update(s.appUser).set({ erAdmin: false }).where(eq(s.appUser.id, x.id));
    await db.update(s.appUser).set({ erAdmin: true }).where(eq(s.appUser.id, B.id));
    await expect(slettBruker({ ...A, erAdmin: true }, B.id)).rejects.toThrow("siste administrator");
    await db.update(s.appUser).set({ erAdmin: false }).where(eq(s.appUser.id, B.id));
    for (const x of andre) await db.update(s.appUser).set({ erAdmin: true }).where(eq(s.appUser.id, x.id));
  });

  it("SVV-nøkkelen lagres kryptert og bare de fire siste tegnene vises", async () => {
    const svv = await import("./svv/nokkel");
    await svv.lagreSvvNokkel("hemmelig-svv-1234");
    const [r] = await db.select().from(s.innstilling);
    expect(r!.verdi).not.toContain("hemmelig");
    expect(await svv.svvStatus()).toMatchObject({ satt: true, leselig: true, sisteFire: "1234" });
    expect(JSON.stringify(await svv.svvStatus())).not.toContain("hemmelig");
    await expect(svv.lagreSvvNokkel("med mellomrom")).rejects.toThrow("uten mellomrom");
    await db.delete(s.innstilling);
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("førstegangsoppsett", () => {
  it("er stengt når en bruker har passord, også med riktig kode", async () => {
    const { db } = await import("@/db");
    const s = await import("@/db/schema");
    const { fullforOppsett, trengerOppsett } = await import("./oppsett");
    const { OPPSETT_NOKKEL, hashOppsettskode } = await import("./oppsettskode");
    await db.insert(s.appUser).values({ epost: `finnes-${Date.now()}@eksempel.no`, navn: "Finnes", passordHash: "x" });
    await db.insert(s.innstilling).values({ nokkel: OPPSETT_NOKKEL, verdi: hashOppsettskode("AAAA-BBBB") });
    expect(await trengerOppsett()).toBe(false);
    const r = await fullforOppsett({ kode: "AAAA-BBBB", navn: "Inntrenger", epost: "inn@eksempel.no", passord: "lang-nok-passord" });
    expect(r).toHaveProperty("feil");
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("logg og backupstatus", () => {
  it("loggfører mislykket innlogging uten det som ble skrevet inn", async () => {
    const { sjekkInnlogging } = await vi.importActual<typeof import("./auth")>("./auth");
    const { hentHendelser } = await import("./logg");
    await sjekkInnlogging("hemmelig-passord-i-feil-felt", "x");
    const rader = await hentHendelser("innlogging");
    expect(rader[0]).toMatchObject({ ok: false, detalj: "Mislykket innlogging, ukjent e-post", bruker: null });
    expect(JSON.stringify(rader)).not.toContain("hemmelig-passord");
  });

  it("sletter rader eldre enn lagringstiden, og brukerens rader når brukeren slettes", async () => {
    const { db } = await import("@/db");
    const s = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    const { ryddLogg, loggHendelse, hentHendelser } = await import("./logg");
    const [u] = await db.insert(s.appUser).values({ epost: `logg-${Date.now()}@eksempel.no`, navn: "Loggbruker" }).returning();
    await db.insert(s.hendelse).values({ type: "system", detalj: "gammel", tid: new Date(Date.now() - 91 * 86_400_000) });
    await loggHendelse("system", "ny", { brukerId: u!.id });
    await ryddLogg();
    expect((await hentHendelser("system")).map((h) => h.detalj)).not.toContain("gammel");
    await db.delete(s.appUser).where(eq(s.appUser.id, u!.id));
    expect((await hentHendelser("system")).map((h) => h.detalj)).not.toContain("ny");
  });

  it("merker backup eldre enn 48 timer", async () => {
    const { db } = await import("@/db");
    const s = await import("@/db/schema");
    const { BACKUP_NOKKEL, backupStatus } = await import("./backupstatus");
    await db.insert(s.innstilling).values({ nokkel: BACKUP_NOKKEL, verdi: '{"database":10,"filer":20}' }).onConflictDoNothing();
    expect(await backupStatus()).toMatchObject({ database: 10, filer: 20, forGammel: false });
    expect((await backupStatus(new Date(Date.now() + 49 * 3_600_000)))!.forGammel).toBe(true);
  });
});
