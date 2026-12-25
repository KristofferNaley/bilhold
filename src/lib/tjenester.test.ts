import { describe, it, expect } from "vitest";
import { liknerNavn, normaliserDato } from "./tjenester";

describe("liknerNavn (regnr-avvik mot SVV)", () => {
  it("godtar ulik skrivemåte av samme bil", () => {
    expect(liknerNavn("Volkswagen", "VOLKSWAGEN")).toBe(true);
    expect(liknerNavn("Škoda", "SKODA")).toBe(true);
    expect(liknerNavn("Golf", "GOLF GTE")).toBe(true);
    expect(liknerNavn("e-Golf", "E-GOLF")).toBe(true);
  });
  it("oppdager ulik bil", () => {
    expect(liknerNavn("Nissan", "TOYOTA")).toBe(false);
    expect(liknerNavn("Leaf", "COROLLA")).toBe(false);
  });
});

describe("normaliserDato", () => {
  it("setter dato etter presisjon", () => {
    expect(normaliserDato("2023-03-17", "maaned", null)).toBe("2023-03-01");
    expect(normaliserDato("2023-03", "maaned", null)).toBe("2023-03-01");
    expect(normaliserDato("2023", "aar", null)).toBe("2023-01-01");
    expect(normaliserDato(null, "eierperiode", "2022-12-28")).toBe("2022-12-28");
    expect(normaliserDato("2024-05-05", "dag", null)).toBe("2024-05-05");
  });
  it("krever dato eller kjøpsdato", () => {
    expect(() => normaliserDato(null, "eierperiode", null)).toThrow(/kjøpsdato/);
    expect(() => normaliserDato(null, "dag", null)).toThrow(/Dato/);
    expect(() => normaliserDato("2023-13-01", "dag", null)).toThrow();
  });
});
