import { PDFArray, PDFDict, PDFDocument, PDFName, degrees } from "@cantoo/pdf-lib";
import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Attachment, Entry, Vehicle } from "@/db/schema";
import { alleDokumenter, historikkFilnavn, historikkModell } from "./historikk-modell";
import { beskjaerBilbilde, lagHistorikkPdf } from "./historikk-pdf";

const bil = { id: 1, regnr: "XA10001", merke: "Testmerke", modell: "Prøve", vin: null, aarsmodell: 2020, avslutning: null } as unknown as Vehicle;
const utgift = (id: number, kategori: string, dato: string, felt: object = {}) =>
  ({ id, kategori, dato, datoPresisjon: "dag", km: 10_000 + id, belop: 123_400, verksted: "Eksempelverksted", notat: `Notat ${id}`, ...felt }) as unknown as Entry;
const vedlegg = (id: number, entryId: number | null, dokumenttype: string | null, felt: object = {}) =>
  ({ id, entryId, dokumenttype, dokumentDato: null, km: null, leverandor: null, tittel: `Fil ${id}`, originalnavn: `${id}.pdf`, type: "pdf", ...felt }) as unknown as Attachment;

const modell = (entries: Entry[], filer: Attachment[]) => historikkModell({ bil, entries, vedlegg: filer, avlesninger: [{ dato: "2026-01-01", km: 1000 }], naaKm: 12_000 }, "2026-12-30");
const tekst = async (pdf: Uint8Array) => {
  const { extractText, getDocumentProxy } = await import("unpdf");
  return (await extractText(await getDocumentProxy(new Uint8Array(pdf)), { mergePages: false })).text.map((t) => t.replace(/\s+/g, " "));
};

describe("historikkModell", () => {
  it("huker av kvitteringer for service, EU-kontroll og reparasjon, og lar resten være av", () => {
    const m = modell(
      [utgift(1, "service", "2026-01-01"), utgift(2, "dekk", "2026-02-01"), utgift(3, "eu_kontroll", "2026-03-01"), utgift(4, "reparasjon", "2026-04-01"), utgift(5, "tilbehor", "2026-05-01")],
      [
        vedlegg(1, 1, "kvittering"), vedlegg(2, 2, "kvittering"), vedlegg(3, 3, null), vedlegg(4, 4, "faktura"), vedlegg(5, 5, "kvittering"),
        vedlegg(6, null, "tilstandsrapport"), vedlegg(7, null, "vognkort"), vedlegg(8, null, "servicehefte"),
        vedlegg(9, 4, "forsikring"), // koblet til en reparasjon, men privat
      ],
    );
    const valgt = alleDokumenter(m).filter((d) => d.standard).map((d) => d.id).sort();
    expect(valgt).toEqual([1, 3, 4, 6, 8]);
    expect(alleDokumenter(m)).toHaveLength(9);
  });
  it("lager filnavn med regnr og dato", () => {
    expect(historikkFilnavn("XA 10001", "2026-12-30")).toBe("Bilhold historikk - XA10001 - 2026-12-30.pdf");
    expect(historikkFilnavn("A/B", "2026-12-30")).toBe("Bilhold historikk - AB - 2026-12-30.pdf");
  });
});

describe("lagHistorikkPdf", () => {
  let pdf2: Buffer, bilde: Buffer;
  beforeAll(async () => {
    const d = await PDFDocument.create();
    d.addPage([595, 842]).drawText("Kvittering side en", { x: 50, y: 700 });
    const p = d.addPage([842, 595]);
    p.drawText("Kvittering side to", { x: 50, y: 500 });
    p.setRotation(degrees(90));
    d.addPage([595, 842]); // blank
    pdf2 = Buffer.from(await d.save());
    bilde = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#88aacc" } }).png().toBuffer();
  });

  const entries = [utgift(1, "service", "2026-01-01"), utgift(2, "dekk", "2026-02-01")];
  const filer = [vedlegg(1, 1, "kvittering"), vedlegg(2, 2, "kvittering", { type: "bilde" })];
  const hentFil = async (id: number) => (id === 1 ? pdf2 : bilde);

  it("tar bare med de valgte vedleggene, med lenke fra raden og fra listen", async () => {
    const hent = vi.fn(hentFil);
    const ut = await lagHistorikkPdf(modell(entries, filer), { medBelop: true, valgte: new Set([1]), hentFil: hent, bilbilde: await beskjaerBilbilde(bilde, 50, 50) });
    expect(hent.mock.calls).toEqual([[1]]);
    const sider = await tekst(ut);
    expect(sider).toHaveLength(4);
    expect(sider[0]).toContain("XA10001");
    expect(sider[0]).toContain("Vedlegg 1");
    expect(sider[0]).toMatch(/Fil 1 .*side 2/);
    expect(sider[0]).not.toContain("Fil 2");
    expect(sider[1]).toContain("Kvittering side en");
    expect(sider[2]).toContain("Kvittering side to");
    expect(sider[3]).toContain("3 av 3");
    expect(sider[3]).toContain("Side 4 av 4");
    const doc = await PDFDocument.load(ut);
    const lenker = doc.getPage(0).node.Annots()!;
    expect(lenker.size()).toBe(2);
    const maal = lenker.lookup(0, PDFDict).lookup(PDFName.of("Dest"), PDFArray).get(0);
    expect(maal).toBe(doc.getPage(1).ref);
  });

  it("skjuler beløp, og lager PDF uten vedlegg", async () => {
    const m = modell(entries, filer);
    const [med] = await tekst(await lagHistorikkPdf(m, { medBelop: true, valgte: new Set(), hentFil }));
    const uten = await tekst(await lagHistorikkPdf(m, { medBelop: false, valgte: new Set(), hentFil }));
    expect(med).toContain("1 234 kr");
    expect(uten).toHaveLength(1);
    expect(uten[0]).not.toMatch(/1 234|Beløp/);
    expect(uten[0]).not.toContain("Vedlegg");
  });

  it("tåler ødelagte filer, tegn fonten mangler og notater lengre enn en side", async () => {
    const stille = vi.spyOn(console, "warn").mockImplementation(() => {});
    const langt = [utgift(1, "service", "2026-01-01", { notat: `Start 🚗 \u0007${"ord ".repeat(3000)}${"x".repeat(400)}\nSlutt` })];
    const ut = await tekst(
      await lagHistorikkPdf(modell(langt, filer), {
        medBelop: true,
        valgte: new Set([1]),
        hentFil: async () => Buffer.from("%PDF-1.4 dette er ikke en pdf"),
      }),
    );
    expect(ut.length).toBeGreaterThan(3);
    expect(ut.join(" ")).toContain("Slutt");
    expect(ut.at(-1)).toContain("kunne ikke settes inn");
    stille.mockRestore();
  });

  it("gir en gyldig PDF for en bil uten hendelser", async () => {
    expect((await tekst(await lagHistorikkPdf(modell([], []), { medBelop: true, valgte: new Set([99]), hentFil })))[0]).toContain("Ingen hendelser");
  });
});
