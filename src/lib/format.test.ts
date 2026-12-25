import { describe, it, expect } from "vitest";
import { kr, krPresis, krPerKm, km, dato, periode, parseKr, parseKm } from "./format";
import { leggTilMnd, dagerMellom, iDag } from "./dato";

// Intl bruker hardt mellomrom som tusenskille; normaliser for lesbare tester
const n = (s: string) => s.replace(/[  ]/g, " ");

describe("format", () => {
  it("kr", () => {
    expect(n(kr(123_456_78))).toBe("123 457 kr");
    expect(kr(null)).toBe("ikke beregnet");
    expect(n(krPresis(123_456))).toBe("1 234,56 kr");
  });
  it("kr/km", () => {
    expect(krPerKm(345)).toBe("3,45 kr/km");
    expect(krPerKm(null)).toBe("ikke beregnet");
  });
  it("km", () => {
    expect(n(km(1234))).toBe("1 234 km");
    expect(km(null)).toBe("–");
  });
  it("dato dd.mm.åååå", () => {
    expect(dato("2024-03-07")).toBe("07.03.2024");
    expect(dato(null)).toBe("–");
  });
  it("periode", () => {
    expect(periode(0)).toBe("0 mnd");
    expect(periode(12)).toBe("1 år");
    expect(periode(27)).toBe("2 år 3 mnd");
  });
});

describe("parseKr", () => {
  it.each([
    ["12 345", 1_234_500],
    ["12345,50", 1_234_550],
    ["12.345,5", 1_234_550],
    ["1234.50", 123_450],
    ["12.345", 1_234_500],
    ["kr 500", 50_000],
    ["0", 0],
  ])("%s → %d øre", (inn, ut) => {
    expect(parseKr(inn)).toBe(ut);
  });
  it("ugyldig gir null", () => {
    expect(parseKr("")).toBeNull();
    expect(parseKr("abc")).toBeNull();
    expect(parseKr("1,234")).toBeNull(); // tre desimaler er tvetydig
  });
});

describe("parseKm", () => {
  it("godtar mellomrom og punktum som tusenskille", () => {
    expect(parseKm("123 456")).toBe(123_456);
    expect(parseKm("123.456 km")).toBe(123_456);
    expect(parseKm("x")).toBeNull();
  });
});

describe("dato-hjelpere", () => {
  it("leggTilMnd klemmer til siste dag", () => {
    expect(leggTilMnd("2024-01-31", 1)).toBe("2024-02-29");
    expect(leggTilMnd("2024-11-15", 3)).toBe("2025-02-15");
  });
  it("dagerMellom", () => {
    expect(dagerMellom("2026-11-04", "2026-12-04")).toBe(30);
    expect(dagerMellom("2026-11-04", "2026-11-01")).toBe(-3);
  });
  it("iDag bruker norsk tid", () => {
    // 23:30 UTC 31.12 = 00:30 1.1 i Oslo
    expect(iDag(new Date("2025-12-31T23:30:00Z"))).toBe("2026-01-01");
  });
});

import { datoMedPresisjon } from "./format";
describe("datoMedPresisjon", () => {
  it("viser etter presisjon", () => {
    expect(datoMedPresisjon("2024-03-07", "dag")).toBe("07.03.2024");
    expect(datoMedPresisjon("2024-03-01", "maaned")).toBe("mars 2024");
    expect(datoMedPresisjon("2024-01-01", "aar")).toBe("2024");
    expect(datoMedPresisjon("2022-12-28", "eierperiode")).toBe("i eierperioden");
  });
});
