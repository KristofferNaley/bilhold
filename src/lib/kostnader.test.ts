import { describe, it, expect } from "vitest";
import { aarMedData, faneSummer, iPeriode, kategorierMedData, lesFane, lesPeriode, maanedsRader, perMaaned, raderIFane, sok, type KostnadRad } from "./kostnader";

let n = 0;
const r = (kategori: KostnadRad["kategori"], dato: string, belop: number, o: Partial<KostnadRad> = {}): KostnadRad => ({
  id: ++n,
  vehicleId: 1,
  kategori,
  dato,
  datoPresisjon: "dag",
  belop,
  verksted: null,
  notat: null,
  kilde: null,
  ...o,
});

const data = [
  r("dekk", "2026-11-04", 45_000, { verksted: "Eksempeldekk" }),
  r("service", "2025-03-01", 500_000),
  r("bompenger", "2026-12-05", 30_000, { verksted: "SkyttelPASS" }),
  r("bompenger", "2026-12-10", 43_900, { verksted: "SkyttelPASS" }),
  r("bompenger", "2026-11-01", 91_500, { verksted: "SkyttelPASS", datoPresisjon: "maaned" }),
  r("parkering", "2026-12-07", 9_900, { notat: "P-hus" }),
];

describe("perioder", () => {
  it("leser år, 12m og alle, og faller tilbake til inneværende år", () => {
    expect(lesPeriode("2025", "2026-12-20")).toEqual({ type: "aar", aar: 2025 });
    expect(lesPeriode("12m", "2026-12-20")).toEqual({ type: "12m" });
    expect(lesPeriode("alle", "2026-12-20")).toEqual({ type: "alle" });
    expect(lesPeriode("rart", "2026-12-20")).toEqual({ type: "aar", aar: 2026 });
  });
  it("filtrerer på periode", () => {
    expect(iPeriode("2026-03-01", { type: "aar", aar: 2026 }, "2026-12-20")).toBe(true);
    expect(iPeriode("2025-12-19", { type: "12m" }, "2026-12-20")).toBe(false);
    expect(iPeriode("2025-12-20", { type: "12m" }, "2026-12-20")).toBe(true);
    expect(iPeriode("2024-01-01", { type: "alle" }, "2026-12-20")).toBe(true);
  });
  it("finner år med data", () => expect(aarMedData(data)).toEqual([2026, 2025]));
});

describe("faner", () => {
  it("deler i hendelser og løpende, og alle er begge", () => {
    expect(raderIFane(data, "hendelser").map((x) => x.kategori)).toEqual(["dekk", "service"]);
    expect(raderIFane(data, "lopende")).toHaveLength(4);
    expect(raderIFane(data, "alle")).toHaveLength(6);
    expect(lesFane("lopende")).toBe("lopende");
    expect(lesFane(undefined)).toBe("hendelser");
  });
  it("summer per fane", () => {
    expect(faneSummer(data).map((f) => [f.fane, f.belop])).toEqual([
      ["hendelser", 545_000],
      ["lopende", 175_300],
      ["alle", 720_300],
    ]);
  });
  it("lister bompenger og parkering som to kategorier", () => {
    expect(kategorierMedData(data, "lopende")).toEqual(["bompenger", "parkering"]);
  });
});

describe("perMaaned (bare for én kategori)", () => {
  const bom = data.filter((x) => x.kategori === "bompenger");
  it("slår sammen per måned og merker anslått dato", () => {
    const m = perMaaned(bom);
    expect(m.map((x) => [x.maaned, x.belop, x.antall, x.harEksaktDato])).toEqual([
      ["2026-12", 73_900, 2, true],
      ["2026-11", 91_500, 1, false],
    ]);
    expect(m[0]!.sisteDato).toBe("2026-12-10");
    expect(m[0]!.kilder).toEqual(["SkyttelPASS"]);
  });
  it("hopper over år/eierperiode", () => {
    expect(perMaaned([r("bompenger", "2024-01-01", 1, { datoPresisjon: "aar" })])).toEqual([]);
  });
});

describe("sok", () => {
  it("søker i verksted, notat og kilde", () => {
    expect(sok(data, "dekk")).toHaveLength(1);
    expect(sok(data, "p-hus")).toHaveLength(1);
    expect(sok(data, "  ")).toHaveLength(6);
  });
});

describe("maanedsRader", () => {
  const rad = (id: number, kategori: KostnadRad["kategori"], dato: string, belop: number, datoPresisjon: KostnadRad["datoPresisjon"] = "dag"): KostnadRad => ({
    id, vehicleId: 1, kategori, dato, datoPresisjon, belop, verksted: null, notat: null, kilde: null,
  });
  it("gir én rad per måned og kategori med sum og antall, aldri bompenger og parkering sammen", () => {
    const { rader, utenMaaned } = maanedsRader([
      rad(1, "bompenger", "2026-11-03", 100),
      rad(2, "bompenger", "2026-11-20", 50),
      rad(3, "parkering", "2026-11-05", 30),
      rad(4, "bompenger", "2026-10-01", 70),
      rad(5, "bompenger", "2026-01-01", 999, "aar"),
    ]);
    expect(rader.map((r) => [r.maaned, r.kategori, r.belop, r.antall])).toEqual([
      ["2026-11", "bompenger", 150, 2],
      ["2026-11", "parkering", 30, 1],
      ["2026-10", "bompenger", 70, 1],
    ]);
    expect(utenMaaned.map((r) => r.id)).toEqual([5]);
  });
});
