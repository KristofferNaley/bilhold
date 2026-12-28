import { describe, expect, it } from "vitest";
import { grenseAndel, kmSiste12Mnd, nesteFornyelse, prognoseGrense } from "./forsikring";

const avl = (...r: [string, number][]) => r.map(([dato, km]) => ({ dato, km }));

describe("kmSiste12Mnd", () => {
  it("regner mellom siste avlesning og samme dato året før", () => {
    expect(kmSiste12Mnd(avl(["2025-06-01", 10_000], ["2026-06-01", 25_000]))).toEqual({ km: 15_000, fraDato: "2025-06-01", tilDato: "2026-06-01" });
  });
  it("interpolerer når det ikke er avlesning akkurat 12 mnd tilbake", () => {
    // 1000 km på 100 dager = 10 km/dag
    const r = kmSiste12Mnd(avl(["2025-01-01", 0], ["2025-04-11", 1000], ["2026-04-11", 4650]))!;
    expect(r.fraDato).toBe("2025-04-11");
    expect(r.km).toBe(3650);
  });
  it("gir null når dataene ikke dekker 12 mnd, eller ved én avlesning", () => {
    expect(kmSiste12Mnd(avl(["2026-01-01", 1], ["2026-06-01", 2]))).toBeNull();
    expect(kmSiste12Mnd(avl(["2026-06-01", 2]))).toBeNull();
  });
  it("ignorerer avlesninger som går baklengs", () => {
    expect(kmSiste12Mnd(avl(["2025-06-01", 10_000], ["2025-12-01", 5_000], ["2026-06-01", 20_000]))!.km).toBe(10_000);
  });
});

describe("grenseAndel", () => {
  it("regner andel, og null uten grense", () => {
    expect(grenseAndel(19_184, 20_000)).toBeCloseTo(0.9592);
    expect(grenseAndel(1, null)).toBeNull();
    expect(grenseAndel(1, 0)).toBeNull();
  });
});

describe("nesteFornyelse", () => {
  it("ruller passerte datoer frem i hele år", () => {
    expect(nesteFornyelse("2027-03-01", "2026-12-20")).toBe("2027-03-01");
    expect(nesteFornyelse("2024-03-01", "2026-12-20")).toBe("2027-03-01");
    expect(nesteFornyelse("2026-12-20", "2026-12-20")).toBe("2026-12-20");
  });
});

describe("prognoseGrense", () => {
  // 10 km/dag i to år. Forsikringsåret går 2026-03-01 → 2027-03-01.
  const jevn = avl(["2024-12-20", 0], ["2025-12-20", 3650], ["2026-12-20", 7300]);
  it("ekstrapolerer lineært fra km hittil i forsikringsåret", () => {
    const p = prognoseGrense({ avlesninger: jevn, grense: 8_000, fornyelse: "2027-03-01", idag: "2026-12-20" })!;
    expect(p.aarStart).toBe("2026-03-01");
    expect(p.kmPerDag).toBeCloseTo(10, 1);
    expect(p.kmHittil).toBe(2940); // 294 dager fra 1.3 til 20.12
    expect(p.forventetVedFornyelse).toBe(3650); // + 71 dager til 1.3
    expect(p.alleredeNadd).toBe(false);
    expect(p.naasFoerFornyelse).toBe(p.forventetVedFornyelse >= 8_000);
  });
  it("nås før fornyelse når grensen ligger innenfor forventet", () => {
    const p = prognoseGrense({ avlesninger: jevn, grense: 2_000, fornyelse: "2027-03-01", idag: "2026-12-20" })!;
    expect(p.kmHittil).toBe(2940);
    expect(p.alleredeNadd).toBe(true);
    expect(p.naasFoerFornyelse).toBe(true);
    expect(p.grenseNaas).toBeNull();
  });
  it("gir en dato når grensen nås senere i året", () => {
    const p = prognoseGrense({ avlesninger: jevn, grense: 3_040, fornyelse: "2027-03-01", idag: "2026-12-20" })!;
    expect(p.grenseNaas).toBe("2026-12-30"); // 100 km igjen ved 10 km/dag
    expect(p.naasFoerFornyelse).toBe(true);
  });
  it("nås ikke før fornyelse når grensen er langt unna", () => {
    const p = prognoseGrense({ avlesninger: jevn, grense: 20_000, fornyelse: "2027-03-01", idag: "2026-12-20" })!;
    expect(p.naasFoerFornyelse).toBe(false);
    expect(p.grenseNaas! > "2027-03-01").toBe(true);
  });
  it("ingen prognose uten 12 mnd data eller uten grense", () => {
    expect(prognoseGrense({ avlesninger: avl(["2026-06-01", 0], ["2026-12-01", 100]), grense: 8000, fornyelse: "2027-03-01", idag: "2026-12-20" })).toBeNull();
    expect(prognoseGrense({ avlesninger: jevn, grense: 0, fornyelse: "2027-03-01", idag: "2026-12-20" })).toBeNull();
  });
  it("kmPerDag 0 gir ingen dato", () => {
    const stille = avl(["2025-12-20", 5000], ["2026-12-20", 5000]);
    const p = prognoseGrense({ avlesninger: stille, grense: 8000, fornyelse: "2027-03-01", idag: "2026-12-20" })!;
    expect(p.grenseNaas).toBeNull();
    expect(p.naasFoerFornyelse).toBe(false);
  });
});

describe("prognoseGrense med oppgitt start-km", () => {
  const avl = [{ dato: "2026-06-01", km: 50_000 }, { dato: "2026-12-01", km: 59_000 }];
  it("regner bruk fra start-km, også uten 12 måneders avlesninger", () => {
    const p = prognoseGrense({ avlesninger: avl, grense: 20_000, fornyelse: "2027-03-01", idag: "2026-12-01", startKm: 48_000 })!;
    expect(p.kmHittil).toBe(11_000);
    expect(p.delvis).toBe(false);
    expect(p.alleredeNadd).toBe(false);
  });
  it("er nådd når start-km + grense er passert", () => {
    const p = prognoseGrense({ avlesninger: avl, grense: 10_000, fornyelse: "2027-03-01", idag: "2026-12-01", startKm: 48_000 })!;
    expect(p.alleredeNadd).toBe(true);
    expect(p.naasFoerFornyelse).toBe(true);
  });
});

describe("prognoseGrense med startdato for avtalen", () => {
  // 10 km/dag i to år
  const jevn = avl(["2024-12-20", 0], ["2025-12-20", 3650], ["2026-12-20", 7300]);
  it("teller ikke km kjørt under forrige avtale", () => {
    const p = prognoseGrense({ avlesninger: jevn, grense: 8_000, fornyelse: "2027-12-01", idag: "2026-12-20", fra: "2026-12-10" })!;
    expect(p).toMatchObject({ aarStart: "2026-12-10", startKm: 7200, kmHittil: 100, delvis: false });
  });
  it("starter på 0 når siste avlesning er fra før avtalen, med prognose fra avtalestart", () => {
    const p = prognoseGrense({ avlesninger: jevn, grense: 8_000, fornyelse: "2028-01-15", idag: "2027-01-16", fra: "2027-01-15" })!;
    expect(p).toMatchObject({ aarStart: "2027-01-15", startKm: null, kmHittil: 0, forventetVedFornyelse: 3650 });
  });
  it("bruker avlesningene i stedet for start-km når avtalen er fornyet siden den startet", () => {
    const p = prognoseGrense({ avlesninger: jevn, grense: 8_000, fornyelse: "2025-12-20", idag: "2026-12-10", fra: "2024-12-20", startKm: 0 })!;
    expect(p).toMatchObject({ aarStart: "2025-12-20", startKm: 3650, kmHittil: 3650 });
  });
  it("stopper prognosen når avtalen slutter før fornyelsen", () => {
    const p = prognoseGrense({ avlesninger: jevn, grense: 3_100, fornyelse: "2027-03-01", idag: "2026-12-20", fra: "2026-03-01", til: "2026-12-30" })!;
    expect(p).toMatchObject({ fornyelse: "2027-03-01", slutt: "2026-12-30", kmHittil: 2940, forventetVedFornyelse: 3040, naasFoerFornyelse: false });
  });
});
