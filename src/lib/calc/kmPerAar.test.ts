import { describe, it, expect } from "vitest";
import { forsikringsgrense, kmPaaDato, kmPerAar, kmPerAarHele, ryddAvlesninger } from "./kmPerAar";

describe("ryddAvlesninger", () => {
  it("sorterer og fjerner baklengs km", () => {
    expect(
      ryddAvlesninger([
        { dato: "2025-06-01", km: 20_000 },
        { dato: "2025-01-01", km: 10_000 },
        { dato: "2025-03-01", km: 9_000 }, // feil: lavere enn før
      ]),
    ).toEqual([
      { dato: "2025-01-01", km: 10_000 },
      { dato: "2025-06-01", km: 20_000 },
    ]);
  });
  it("beholder høyeste km på samme dato", () => {
    expect(ryddAvlesninger([{ dato: "2025-01-01", km: 5 }, { dato: "2025-01-01", km: 7 }])).toEqual([{ dato: "2025-01-01", km: 7 }]);
  });
});

describe("kmPaaDato", () => {
  const avl = [
    { dato: "2025-01-01", km: 0 },
    { dato: "2025-01-11", km: 1000 },
  ];
  it("interpolerer lineært", () => {
    expect(kmPaaDato(avl, "2025-01-06")).toBe(500);
  });
  it("er null utenfor intervallet", () => {
    expect(kmPaaDato(avl, "2024-12-31")).toBeNull();
    expect(kmPaaDato(avl, "2025-02-01")).toBeNull();
  });
});

describe("kmPerAar", () => {
  it("bruker siste 12 måneder når data dekker det", () => {
    const e = kmPerAar([
      { dato: "2023-01-01", km: 0 },
      { dato: "2025-11-01", km: 40_000 }, // gammelt mønster, deretter mindre kjøring
      { dato: "2026-11-01", km: 50_000 },
    ]);
    expect(e).toMatchObject({ grunnlag: "siste_12_mnd", fraDato: "2025-11-01", tilDato: "2026-11-01", km: 10_000 });
    expect(e!.kmPerAar).toBe(10_007); // 10 000 km over 365 dager, skalert til 365,25
  });

  it("interpolerer start for 12-månedersvinduet", () => {
    const e = kmPerAar([
      { dato: "2024-11-01", km: 0 },
      { dato: "2026-11-01", km: 30_000 },
    ]);
    expect(e?.grunnlag).toBe("siste_12_mnd");
    expect(e?.km).toBe(15_000); // 365 av 730 dager → halvparten
  });

  it("faller tilbake på hele perioden under ett år", () => {
    const e = kmPerAar([
      { dato: "2026-05-01", km: 10_000 },
      { dato: "2026-11-01", km: 16_000 },
    ]);
    expect(e?.grunnlag).toBe("eierperiode");
    expect(e?.kmPerAar).toBe(Math.round((6000 / 184) * 365.25));
  });

  it("er null med for lite data", () => {
    expect(kmPerAar([])).toBeNull();
    expect(kmPerAar([{ dato: "2026-01-01", km: 5 }])).toBeNull();
    expect(kmPerAar([{ dato: "2026-10-20", km: 5 }, { dato: "2026-11-01", km: 500 }])).toBeNull();
  });

  it("0 km kjørt gir 0, ikke null", () => {
    expect(kmPerAar([{ dato: "2026-01-01", km: 5 }, { dato: "2026-06-01", km: 5 }])?.kmPerAar).toBe(0);
  });

  it("kmPerAarHele bruker alltid hele perioden", () => {
    expect(
      kmPerAarHele([
        { dato: "2024-11-01", km: 0 },
        { dato: "2026-11-01", km: 30_000 },
      ])?.km,
    ).toBe(30_000);
  });
});

describe("forsikringsgrense", () => {
  it("velger minste grense som dekker", () => {
    expect(forsikringsgrense(11_000)).toEqual({ grense: 12_000, naerGrensen: true, nesteGrense: 16_000 });
    expect(forsikringsgrense(9_000)).toEqual({ grense: 12_000, naerGrensen: false, nesteGrense: 16_000 });
    expect(forsikringsgrense(12_000).grense).toBe(12_000);
  });
  it("over alle grenser", () => {
    expect(forsikringsgrense(55_000).grense).toBeNull();
  });
});
