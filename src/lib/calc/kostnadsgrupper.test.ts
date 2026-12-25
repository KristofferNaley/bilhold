import { describe, it, expect } from "vitest";
import { belopPerMaaned, belopSiden, etAarTilbake, kostnadPerGruppe } from "./kostnadsgrupper";

const e = (kategori: "bompenger" | "parkering" | "dekk" | "service", dato: string, belop: number, datoPresisjon: "dag" | "maaned" | "aar" = "dag") => ({
  kategori,
  dato,
  belop,
  datoPresisjon,
});

describe("kostnadPerGruppe", () => {
  it("deler i hendelser og løpende, med bompenger og parkering som egne kategorier", () => {
    const g = kostnadPerGruppe([e("dekk", "2026-11-04", 45_000), e("service", "2026-05-01", 500_000), e("bompenger", "2026-10-01", 130_000), e("parkering", "2026-10-03", 20_000)]);
    expect(g.hendelse).toMatchObject({ belop: 545_000, antall: 2 });
    expect(g.lopende).toMatchObject({ belop: 150_000, antall: 2 });
    expect(g.lopende.kategorier.map((k) => [k.kategori, k.belop])).toEqual([
      ["bompenger", 130_000],
      ["parkering", 20_000],
    ]);
  });
  it("tåler tom liste", () => {
    const g = kostnadPerGruppe([]);
    expect(g.hendelse.belop).toBe(0);
    expect(g.lopende.kategorier).toEqual([]);
  });
});

describe("belopPerMaaned", () => {
  const data = [e("bompenger", "2026-11-01", 91_500, "maaned"), e("bompenger", "2026-12-05", 30_000), e("bompenger", "2026-12-10", 43_900), e("parkering", "2026-12-07", 9_900), e("bompenger", "2026-01-01", 1, "aar")];
  it("ser bare på én kategori og teller ikke parkering med", () => {
    const r = belopPerMaaned(data, "bompenger", "2026-12", 3);
    expect(r.map((x) => x.maaned)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(r.map((x) => x.belop)).toEqual([0, 91_500, 73_900]);
    expect(r[2]!.antall).toBe(2);
  });
  it("hopper over årsskiftet og utelater oppføringer uten måned", () => {
    const r = belopPerMaaned(data, "bompenger", "2026-01", 3);
    expect(r.map((x) => x.maaned)).toEqual(["2025-11", "2025-12", "2026-01"]);
    expect(r[2]!.belop).toBe(0);
  });
});

describe("belopSiden / etAarTilbake", () => {
  it("summerer én kategori fra en dato", () => {
    const d = [e("parkering", "2026-01-10", 10_000), e("parkering", "2025-01-10", 99_000), e("bompenger", "2026-02-01", 5_000)];
    expect(belopSiden(d, "parkering", "2025-12-20")).toEqual({ belop: 10_000, antall: 1 });
  });
  it("finner samme dato i fjor", () => {
    expect(etAarTilbake("2026-12-20")).toBe("2025-12-20");
    expect(etAarTilbake("2028-02-29")).toBe("2027-02-28");
  });
});
