import { describe, expect, it } from "vitest";
import { energiAar, energiPerMaaned, energiType, sisteLading, type EnergiRad } from "./energi";

const L = (id: number, dato: string, belop: number, kwh: number | null, ladested: EnergiRad["ladested"] = "hjemme"): EnergiRad => ({ id, dato, kategori: "lading", belop, kwh, ladested });
const D = (id: number, dato: string, belop: number): EnergiRad => ({ id, dato, kategori: "drivstoff", belop, kwh: null, ladested: null });

describe("energiAar", () => {
  it("gir år med data, nyeste først", () => expect(energiAar([L(1, "2024-05-01", 1, 1), D(2, "2026-01-01", 1), L(3, "2024-06-01", 1, 1)])).toEqual(["2026", "2024"]));
  it("er tom uten oppføringer", () => expect(energiAar([])).toEqual([]));
});

describe("energiPerMaaned", () => {
  const m = energiPerMaaned([L(1, "2026-11-03", 10000, 50), L(2, "2026-11-20", 6000, 20), D(3, "2026-11-20", 500), L(4, "2025-11-01", 999, 9)], "2026");
  it("gir tolv måneder og bare valgt år", () => {
    expect(m).toHaveLength(12);
    expect(m[0]).toEqual({ maaned: "2026-01", belop: 0, rader: [] });
    expect(m[10]!.belop).toBe(16500);
  });
  it("sorterer nyeste først, også på samme dag", () => expect(m[10]!.rader.map((r) => r.id)).toEqual([3, 2, 1]));
});

describe("sisteLading", () => {
  it("tar pris og sted fra nyeste lading og hopper over drivstoff", () => {
    expect(sisteLading([L(1, "2026-01-01", 1000, 10), L(2, "2026-02-01", 6000, 20, "offentlig"), D(3, "2026-03-01", 50000)])).toEqual({ orePerKwh: 300, sted: "offentlig" });
  });
  it("gir ingen pris uten kWh, og null uten ladinger", () => {
    expect(sisteLading([L(1, "2026-01-01", 1000, null, null)])).toEqual({ orePerKwh: null, sted: null });
    expect(sisteLading([D(1, "2026-01-01", 1000)])).toBeNull();
  });
});

describe("energiType", () => {
  it("skiller elbil, hybrid og fossil", () => {
    expect(energiType("Elektrisk").tekst).toBe("Lading");
    expect(energiType("Bensin + elektrisk").tekst).toBe("Lading og drivstoff");
    expect(energiType("Diesel").tekst).toBe("Drivstoff");
  });
});
