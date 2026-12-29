import { describe, expect, it } from "vitest";
import { kmPerAarOgMaaned, kmPerMaaned, vurderGrense } from "./kmPerMaaned";
import type { KmEstimat } from "./kmPerAar";

describe("kmPerMaaned", () => {
  it("bruker avlesningene ved månedsskiftene", () => {
    const avl = [{ dato: "2025-01-01", km: 1000 }, { dato: "2025-02-01", km: 1900 }, { dato: "2025-03-01", km: 2300 }];
    expect(kmPerMaaned(avl, "2025-01", "2025-02")).toEqual([
      { maaned: "2025-01", km: 900, anslag: false, delvis: false },
      { maaned: "2025-02", km: 400, anslag: false, delvis: false },
    ]);
  });
  it("er ukjent der ingen avlesninger dekker, ikke 0", () => {
    const avl = [{ dato: "2025-02-01", km: 0 }, { dato: "2025-03-01", km: 300 }];
    expect(kmPerMaaned(avl, "2025-01", "2025-04").map((m) => m.km)).toEqual([null, 300, null, null]);
    expect(kmPerMaaned([], "2025-01", "2025-01")[0]!.km).toBeNull();
    expect(kmPerMaaned([{ dato: "2025-01-10", km: 5 }], "2025-01", "2025-01")[0]!.km).toBeNull();
  });
  it("merker første og siste måned som delvis", () => {
    const avl = [{ dato: "2025-01-16", km: 0 }, { dato: "2025-02-01", km: 160 }, { dato: "2025-02-11", km: 260 }];
    expect(kmPerMaaned(avl, "2025-01", "2025-02")).toMatchObject([{ km: 160, delvis: true }, { km: 100, delvis: true }]);
  });
  it("merker månedene som anslag når det er langt mellom avlesningene", () => {
    const avl = [{ dato: "2025-01-01", km: 0 }, { dato: "2025-05-01", km: 1200 }, { dato: "2025-06-01", km: 1300 }];
    const r = kmPerMaaned(avl, "2025-01", "2025-05");
    expect(r.map((m) => m.anslag)).toEqual([true, true, true, true, false]);
    expect(r.reduce((s, m) => s + m.km!, 0)).toBe(1300);
  });
  it("går over årsskiftet", () => {
    const avl = [{ dato: "2025-12-01", km: 0 }, { dato: "2026-01-01", km: 500 }, { dato: "2026-02-01", km: 700 }];
    expect(kmPerMaaned(avl, "2025-12", "2026-01").map((m) => m.km)).toEqual([500, 200]);
    expect(kmPerAarOgMaaned(avl).map((a) => [a.aar, a.sum, a.maaneder.length])).toEqual([[2026, 200, 12], [2025, 500, 12]]);
  });
});

describe("vurderGrense", () => {
  const est = (kmPerAar: number, grunnlag: KmEstimat["grunnlag"] = "siste_12_mnd") => ({ kmPerAar, grunnlag }) as KmEstimat;
  it("sier fra når grensen er for lav", () => {
    expect(vurderGrense(est(13_000), 12_000)).toEqual({ type: "for_lav", forslag: 16_000 });
    expect(vurderGrense(est(50_000), 40_000)).toEqual({ type: "for_lav", forslag: null });
  });
  it("foreslår lavere grense bare med god margin og et helt år", () => {
    expect(vurderGrense(est(9_000), 16_000)).toEqual({ type: "kan_senkes", forslag: 12_000 });
    expect(vurderGrense(est(11_500), 16_000)).toEqual({ type: "passer" }); // nær 12 000
    expect(vurderGrense(est(9_000, "eierperiode"), 16_000)).toEqual({ type: "passer" });
    expect(vurderGrense(est(9_000), 12_000)).toEqual({ type: "passer" });
  });
});
