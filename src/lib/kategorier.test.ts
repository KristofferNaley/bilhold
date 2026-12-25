import { describe, it, expect } from "vitest";
import { GAMLE_KATEGORIER, KATEGORI_GRUPPE, KATEGORIER } from "./kategorier";
import { KATEGORI_KORT, KATEGORI_NAVN } from "./format";
import { fordelingPerKategori } from "./calc";

describe("bompenger og parkering", () => {
  it("er to egne kategorier, og den gamle finnes ikke lenger", () => {
    expect(KATEGORIER).toContain("bompenger");
    expect(KATEGORIER).toContain("parkering");
    expect(KATEGORIER as readonly string[]).not.toContain("parkering_bompenger");
    expect(GAMLE_KATEGORIER.parkering_bompenger).toMatch(/bompenger.*parkering/);
  });
  it("har egne navn og gruppe, begge under Løpende", () => {
    for (const k of KATEGORIER) {
      expect(KATEGORI_NAVN[k]).toBeTruthy();
      expect(KATEGORI_KORT[k]).toBeTruthy();
      expect(KATEGORI_GRUPPE[k]).toBeTruthy();
    }
    expect(KATEGORI_NAVN.bompenger).not.toBe(KATEGORI_NAVN.parkering);
    expect(KATEGORI_GRUPPE.bompenger).toBe("lopende");
    expect(KATEGORI_GRUPPE.parkering).toBe("lopende");
  });
  it("gir to rader i fordelingen, aldri én sammenslått", () => {
    const f = fordelingPerKategori([
      { kategori: "bompenger", belop: 100_000 },
      { kategori: "bompenger", belop: 50_000 },
      { kategori: "parkering", belop: 20_000 },
    ]);
    expect(f.map((x) => x.kategori)).toEqual(["bompenger", "parkering"]);
    expect(f[0]).toMatchObject({ belop: 150_000, antall: 2 });
    expect(f[1]).toMatchObject({ belop: 20_000, antall: 1 });
  });
});
