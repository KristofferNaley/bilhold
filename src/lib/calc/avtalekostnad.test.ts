import { describe, expect, it } from "vitest";
import { avtaleKostnad, dekketTil, foersteUdekkede } from "./avtalekostnad";

const pris = { premie: 1_200_000, betaling: "maanedlig", tfaBelop: null, tfaFrekvens: null, tfaIPremien: true } as const;

describe("avtaleKostnad", () => {
  it("er bare premien når avgiften ikke er oppgitt", () => expect(avtaleKostnad(pris)).toEqual({ forsikring: 100_000, avgift: 0 }));
  it("trekker avgiften fra premien når den er med, så summen er det som betales", () => {
    expect(avtaleKostnad({ ...pris, tfaBelop: 30_000, tfaFrekvens: "maanedlig" })).toEqual({ forsikring: 70_000, avgift: 30_000 });
    expect(avtaleKostnad({ ...pris, tfaBelop: 360_000, tfaFrekvens: "aarlig" })).toEqual({ forsikring: 70_000, avgift: 30_000 });
  });
  it("legger avgiften til når den kommer i tillegg", () => {
    expect(avtaleKostnad({ ...pris, betaling: "aarlig", tfaBelop: 30_000, tfaFrekvens: "maanedlig", tfaIPremien: false })).toEqual({ forsikring: 1_200_000, avgift: 360_000 });
  });
});

describe("utgifter ført for hånd", () => {
  it("dekker ut perioden datoen er kjent for", () => {
    expect(dekketTil([{ dato: "2026-02-10", datoPresisjon: "dag" }, { dato: "2025-01-01", datoPresisjon: "dag" }], "2026-01-01", null)).toBe("2026-02-10");
    expect(dekketTil([{ dato: "2026-01-01", datoPresisjon: "aar" }], "2026-03-01", null)).toBe("2026-12-31");
    expect(dekketTil([{ dato: "2026-04-01", datoPresisjon: "eierperiode" }], "2026-03-01", null)).toBeNull();
  });
  it("første trekk etterpå beholder rytmen", () => {
    expect(foersteUdekkede("2026-01-31", "maanedlig", "2026-02-28")).toBe("2026-03-31");
    expect(foersteUdekkede("2026-01-15", "kvartalsvis", null)).toBe("2026-01-15");
  });
});
