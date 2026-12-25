import { describe, expect, it } from "vitest";
import { driftMotFjor, ladingIAar, snittPerMaaned12 } from "./nokkeltall";

const r = (kategori: "service" | "bompenger" | "lading", dato: string, belop: number, kwh?: number) => ({ kategori, dato, belop, kwh, datoPresisjon: "dag" as const });

describe("driftMotFjor", () => {
  it("sammenligner hittil i år med samme periode i fjor", () => {
    const x = driftMotFjor([r("service", "2026-03-01", 150), r("service", "2025-03-01", 100), r("service", "2025-12-01", 999), r("service", "2026-12-25", 5)], "2026-12-20");
    expect(x).toEqual({ iAar: 150, iFjor: 1099, endringProsent: ((150 - 1099) / 1099) * 100 });
  });
  it("gir prosent opp og ned, og null uten fjorårstall", () => {
    expect(driftMotFjor([r("service", "2026-01-01", 150), r("service", "2025-01-01", 100)], "2026-06-01").endringProsent).toBeCloseTo(50);
    expect(driftMotFjor([r("service", "2026-01-01", 150)], "2026-06-01").endringProsent).toBeNull();
  });
  it("tåler 29. februar", () => {
    expect(driftMotFjor([r("service", "2027-02-28", 1)], "2028-02-29").iFjor).toBe(1);
  });
});

describe("snittPerMaaned12", () => {
  it("deler siste 12 mnd på 12 og ignorerer andre kategorier", () => {
    const rader = [r("bompenger", "2026-06-01", 1200), r("bompenger", "2025-12-21", 1200), r("bompenger", "2025-12-20", 9999), r("service", "2026-06-01", 777)];
    expect(snittPerMaaned12(rader, "bompenger", "2026-12-20")).toBe(200);
  });
  it("null uten oppføringer", () => expect(snittPerMaaned12([], "bompenger", "2026-12-20")).toBeNull());
});

describe("ladingIAar", () => {
  it("regner snitt kr/kWh bare på oppføringer med kWh", () => {
    const x = ladingIAar([r("lading", "2026-01-01", 1000, 100), r("lading", "2026-02-01", 3000, 200), r("lading", "2026-03-01", 500), r("lading", "2025-03-01", 9999, 1)], "2026");
    expect(x).toEqual({ belop: 4500, kwh: 300, orePerKwh: 13, antall: 3 }); // (1000+3000)/300 = 13,3
  });
  it("tomt gir null-snitt", () => expect(ladingIAar([], "2026").orePerKwh).toBeNull());
});
