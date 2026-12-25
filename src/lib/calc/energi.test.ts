import { describe, expect, it } from "vitest";
import { forbruk, kmPaaDato, ladingPerMaaned, ladingPerSted, forbrukPerIntervall } from "./energi";

const L = (dato: string, belop: number, kwh: number | null, ladested: "hjemme" | "jobb" | "offentlig" | null = "hjemme") => ({ dato, belop, kwh, ladested });

describe("kmPaaDato", () => {
  const avl = [{ dato: "2026-01-01", km: 1000 }, { dato: "2026-01-11", km: 2000 }];
  it("interpolerer og gir null utenfor spennet", () => {
    expect(kmPaaDato(avl, "2026-01-06")).toBe(1500);
    expect(kmPaaDato(avl, "2026-01-01")).toBe(1000);
    expect(kmPaaDato(avl, "2025-12-31")).toBeNull();
    expect(kmPaaDato(avl, "2026-02-01")).toBeNull();
  });
});

describe("ladingPerMaaned / ladingPerSted", () => {
  const r = [L("2026-11-03", 10000, 50), L("2026-11-20", 6000, 20, "offentlig"), L("2026-10-01", 3000, null)];
  it("summerer per måned og snitter bare på oppføringer med kWh", () => {
    const m = ladingPerMaaned(r);
    expect(m.map((x) => x.maaned)).toEqual(["2026-11", "2026-10"]);
    expect(m[0]).toMatchObject({ belop: 16000, kwh: 70, antall: 2, orePerKwh: 229 });
    expect(m[1]).toMatchObject({ kwh: 0, orePerKwh: null });
  });
  it("fordeler på sted", () => {
    const s = ladingPerSted(r);
    expect(s.find((x) => x.sted === "offentlig")).toMatchObject({ belop: 6000, orePerKwh: 300 });
  });
});

describe("forbruk", () => {
  const avl = [{ dato: "2026-01-01", km: 10000 }, { dato: "2026-03-01", km: 11000 }];
  it("regner kWh/100 km uten første lading", () => {
    const r = [L("2026-01-01", 1, 40), L("2026-02-01", 20000, 100), L("2026-03-01", 10000, 50)];
    const f = forbruk(r, avl)!;
    expect(f.km).toBe(1000);
    expect(f.kwhPer100Km).toBe(15);
    expect(f.orePerKm).toBe(30);
  });
  it("gir null med for få ladinger, for kort strekning eller uten avlesninger", () => {
    expect(forbruk([L("2026-01-01", 1, 40), L("2026-03-01", 1, 40)], avl)).toBeNull();
    expect(forbruk([L("2026-01-01", 1, 4), L("2026-01-02", 1, 4), L("2026-01-03", 1, 4)], avl)).toBeNull();
    expect(forbruk([L("2026-01-01", 1, 4), L("2026-02-01", 1, 4), L("2026-03-01", 1, 4)], [])).toBeNull();
  });
});

describe("forbrukPerIntervall", () => {
  const lad = (dato: string, kwh: number) => ({ dato, belop: kwh * 100, kwh, ladested: null });
  const avl = [{ dato: "2025-01-01", km: 0 }, { dato: "2025-01-10", km: 100 }, { dato: "2025-04-01", km: 2000 }, { dato: "2026-01-01", km: 9000 }];

  it("slår sammen korte intervaller og stopper ved siste lading", () => {
    const r = forbrukPerIntervall([lad("2025-01-01", 40), lad("2025-02-01", 200), lad("2025-04-01", 160)], avl);
    expect(r).toEqual([{ fra: "2025-01-01", til: "2025-04-01", km: 2000, kwh: 360, belop: 36_000, kwhPer100Km: 18, orePerKm: 18 }]);
  });
  it("er tom uten ladinger", () => expect(forbrukPerIntervall([], avl)).toEqual([]));
});
