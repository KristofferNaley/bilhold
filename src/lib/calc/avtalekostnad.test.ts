import { describe, expect, it } from "vitest";
import { avtaleTrekk, dekketTil, foersteUdekkede } from "./avtalekostnad";

const pris = { premie: 1_200_000, betaling: "maanedlig", tfaBelop: null, tfaFrekvens: null, tfaIPremien: true } as const;

describe("avtaleTrekk", () => {
  it("er bare premien når avgiften ikke er oppgitt eller er med i premien", () => {
    expect(avtaleTrekk(pris)).toBe(100_000);
    expect(avtaleTrekk({ ...pris, tfaBelop: 30_000, tfaFrekvens: "maanedlig" })).toBe(100_000);
  });
  it("er premie og avgift samlet når avgiften kommer i tillegg", () => {
    expect(avtaleTrekk({ ...pris, tfaBelop: 30_000, tfaFrekvens: "maanedlig", tfaIPremien: false })).toBe(130_000);
    expect(avtaleTrekk({ ...pris, tfaBelop: 360_000, tfaFrekvens: "aarlig", tfaIPremien: false })).toBe(130_000);
    expect(avtaleTrekk({ ...pris, betaling: "aarlig", tfaBelop: 30_000, tfaFrekvens: "maanedlig", tfaIPremien: false })).toBe(1_560_000);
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
