import { describe, it, expect } from "vitest";
import { beregnForfall, forfallForBil, kmTerskel, maaVarsles, type PaaminnelseInput } from "./reminders";

const idag = "2026-11-04";
const base: PaaminnelseInput = {
  type: "service",
  intervallKm: null,
  intervallMnd: null,
  sistUtfortDato: null,
  sistUtfortKm: null,
  aktiv: true,
};

describe("kmTerskel", () => {
  it("er minst 1 000 km", () => {
    expect(kmTerskel(5000)).toBe(1000);
  });
  it("er 10 % for lange intervaller", () => {
    expect(kmTerskel(30_000)).toBe(3000);
  });
});

describe("beregnForfall – km", () => {
  const p = { ...base, intervallKm: 15_000, sistUtfortKm: 100_000 };
  it("ok langt unna", () => {
    const f = beregnForfall(p, { naaKm: 105_000, euFrist: null, idag });
    expect(f).toMatchObject({ status: "ok", nesteKm: 115_000, gjenstaarKm: 10_000 });
  });
  it("snart innenfor 1 500 km (10 % av 15 000)", () => {
    expect(beregnForfall(p, { naaKm: 113_500, euFrist: null, idag }).status).toBe("snart");
    expect(beregnForfall(p, { naaKm: 113_499, euFrist: null, idag }).status).toBe("ok");
  });
  it("snart innenfor 1 000 km på korte intervaller", () => {
    const kort = { ...base, intervallKm: 5000, sistUtfortKm: 0 };
    expect(beregnForfall(kort, { naaKm: 4000, euFrist: null, idag }).status).toBe("snart");
    expect(beregnForfall(kort, { naaKm: 3999, euFrist: null, idag }).status).toBe("ok");
  });
  it("forfalt når passert", () => {
    expect(beregnForfall(p, { naaKm: 115_001, euFrist: null, idag }).status).toBe("forfalt");
  });
  it("ukjent uten km-stand", () => {
    expect(beregnForfall(p, { naaKm: null, euFrist: null, idag }).status).toBe("ukjent");
  });
});

describe("beregnForfall – dato", () => {
  const p = { ...base, intervallMnd: 12, sistUtfortDato: "2025-12-01" };
  it("snart innen 30 dager", () => {
    const f = beregnForfall(p, { naaKm: null, euFrist: null, idag });
    expect(f).toMatchObject({ status: "snart", nesteDato: "2026-12-01", gjenstaarDager: 27 });
  });
  it("ok når mer enn 30 dager", () => {
    expect(beregnForfall({ ...p, sistUtfortDato: "2026-01-01" }, { naaKm: null, euFrist: null, idag }).status).toBe("ok");
  });
  it("forfalt etter fristen", () => {
    expect(beregnForfall({ ...p, sistUtfortDato: "2025-10-01" }, { naaKm: null, euFrist: null, idag }).status).toBe("forfalt");
  });
});

describe("beregnForfall – kombinert", () => {
  it("verste status vinner", () => {
    const p = { ...base, intervallKm: 20_000, sistUtfortKm: 0, intervallMnd: 12, sistUtfortDato: "2025-11-20" };
    // km: ok (10 000 igjen), dato: snart (16 dager)
    expect(beregnForfall(p, { naaKm: 10_000, euFrist: null, idag }).status).toBe("snart");
  });
});

describe("EU-kontroll", () => {
  it("bruker SVV-frist i stedet for intervall", () => {
    const p = { ...base, type: "eu_kontroll", intervallMnd: 24, sistUtfortDato: "2020-01-01" };
    const f = beregnForfall(p, { naaKm: null, euFrist: "2026-11-20", idag });
    expect(f).toMatchObject({ nesteDato: "2026-11-20", gjenstaarDager: 16, status: "snart" });
  });
  it("utledes automatisk fra SVV-frist når påminnelse mangler", () => {
    const liste = forfallForBil([], { naaKm: null, euFrist: "2027-06-01", idag });
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({ paaminnelse: null, type: "eu_kontroll", forfall: { status: "ok" } });
  });
  it("legges ikke til dobbelt", () => {
    const liste = forfallForBil([{ ...base, type: "eu_kontroll" }], { naaKm: null, euFrist: "2027-06-01", idag });
    expect(liste).toHaveLength(1);
    expect(liste[0]?.paaminnelse).not.toBeNull();
  });
});

describe("forfallForBil", () => {
  it("hopper over inaktive og sorterer mest presserende først", () => {
    const liste = forfallForBil(
      [
        { ...base, type: "a", intervallMnd: 12, sistUtfortDato: "2026-06-01" }, // ok
        { ...base, type: "b", intervallMnd: 12, sistUtfortDato: "2025-10-01" }, // forfalt
        { ...base, type: "c", intervallMnd: 12, sistUtfortDato: "2025-11-10" }, // snart
        { ...base, type: "d", aktiv: false, intervallMnd: 1, sistUtfortDato: "2020-01-01" },
      ],
      { naaKm: null, euFrist: null, idag },
    );
    expect(liste.map((x) => x.type)).toEqual(["b", "c", "a"]);
    expect(liste.filter((x) => maaVarsles(x.forfall)).map((x) => x.type)).toEqual(["b", "c"]);
  });
});
