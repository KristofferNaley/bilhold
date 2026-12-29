import { describe, expect, it } from "vitest";
import { KATEGORIER } from "./kategorier";
import type { KostnadRad } from "./kostnader";
import { POSTGRUPPE, lagOversikt, posterIKolonne, samletIKolonne, valgtKolonne } from "./maanedsoversikt";

let n = 0;
const r = (kategori: KostnadRad["kategori"], dato: string, belop: number, datoPresisjon: KostnadRad["datoPresisjon"] = "dag"): KostnadRad => ({ id: ++n, vehicleId: 1, kategori, dato, datoPresisjon, belop, verksted: null, notat: null, kilde: null });
const idag = "2026-08-20";
const aar = { type: "aar", aar: 2026 } as const;
const data = [
  r("bompenger", "2026-07-03", 100),
  r("bompenger", "2026-07-20", 50),
  r("parkering", "2026-07-05", 30),
  r("forsikring", "2026-08-01", 700),
  r("service", "2026-01-01", 5000, "aar"),
  r("bompenger", "2025-07-09", 90),
  r("dekk", "2023-04-01", 4000, "eierperiode"),
];

describe("lagOversikt", () => {
  it("har tolv måneder for et år, og bompenger og parkering på hver sin linje", () => {
    const o = lagOversikt(data, aar, idag);
    expect(o.kolonner).toHaveLength(12);
    expect(o.poster.map((p) => [p.kategori, p.belop[6], p.sum])).toEqual([["forsikring", 0, 700], ["bompenger", 150, 150], ["parkering", 30, 30], ["service", 0, 5000]]);
    expect(o.kolonner[6]).toMatchObject({ nokkel: "2026-07", lang: "juli 2026", sum: 180, antall: 3, grupper: { faste: 0, bruk: 180, verksted: 0 } });
  });
  it("tar med beløp uten måned i summen, men ikke i en kolonne", () => {
    const o = lagOversikt(data, aar, idag);
    expect(o.udatert).toBe(5000);
    expect(o.sum).toBe(5880);
    expect(o.kolonner.reduce((a, k) => a + k.sum, 0) + o.udatert).toBe(o.sum);
    expect(o.grupper).toEqual({ faste: 700, bruk: 180, verksted: 5000 });
  });
  it("viser siste 12 mnd over årsskiftet med årstall der året begynner", () => {
    const k = lagOversikt(data, { type: "12m" }, idag).kolonner;
    expect(k[0]!.nokkel).toBe("2025-08");
    expect(k.at(-1)!.nokkel).toBe("2026-08");
    expect(k.map((x) => x.kort).filter((x) => /\d/.test(x))).toEqual(["aug 25", "jan 26"]);
  });
  it("har én kolonne per år for hele eierperioden, også år uten utgifter", () => {
    const o = lagOversikt([...data, r("service", "2023-05-01", 10)], { type: "alle" }, idag);
    expect(o.kolonner.map((k) => [k.nokkel, k.sum])).toEqual([["2023", 10], ["2024", 0], ["2025", 90], ["2026", 5880]]);
    expect(o.udatert).toBe(4000);
  });
  it("tåler at det ikke finnes noe", () => {
    expect(lagOversikt([], { type: "alle" }, idag)).toMatchObject({ kolonner: [], poster: [], sum: 0 });
  });
  it("har en gruppe for alle kategorier", () => expect(Object.keys(POSTGRUPPE).sort()).toEqual([...KATEGORIER].sort()));
});

describe("valgt kolonne", () => {
  it("er valget i adressen, ellers den siste med utgifter", () => {
    const o = lagOversikt(data, aar, idag);
    expect(valgtKolonne(o, "2026-02")!.nokkel).toBe("2026-02");
    expect(valgtKolonne(o, "tull")!.nokkel).toBe("2026-08");
    expect(valgtKolonne(lagOversikt([], aar, idag), undefined)).toBeNull();
  });
  it("lister postene hver for seg og finner samme måned året før", () => {
    expect(posterIKolonne(data, aar, idag, "2026-07").map((p) => [p.kategori, p.belop, p.rader.length])).toEqual([["bompenger", 150, 2], ["parkering", 30, 1]]);
    expect(samletIKolonne(data, "2025-07")).toBe(90);
    expect(samletIKolonne(data, "2025-08")).toBeNull();
    expect(samletIKolonne(data, "2025")).toBe(90);
  });
});
