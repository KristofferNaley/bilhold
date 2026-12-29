import { describe, it, expect } from "vitest";
import {
  eierperiodeMnd,
  naavaerendeKm,
  kjortKm,
  sisteVerdivurdering,
  verditap,
  driftskostnad,
  totalkostnad,
  perKm,
  perMnd,
  fordelingPerKategori,
  kostnadIAar,
  bilokonomi,
  type BilInput,
} from "./index";

describe("eierperiodeMnd", () => {
  it("teller hele måneder", () => {
    expect(eierperiodeMnd("2020-01-15", "2021-01-15")).toBe(12);
    expect(eierperiodeMnd("2020-01-15", "2021-01-14")).toBe(11);
    expect(eierperiodeMnd("2020-01-31", "2020-02-29")).toBe(0);
  });
  it("er 0 samme dag og aldri negativ", () => {
    expect(eierperiodeMnd("2024-05-01", "2024-05-01")).toBe(0);
    expect(eierperiodeMnd("2024-05-01", "2023-01-01")).toBe(0);
  });
});

describe("naavaerendeKm", () => {
  it("er høyeste avlesning, uavhengig av rekkefølge", () => {
    expect(naavaerendeKm([{ km: 1000 }, { km: 5000 }, { km: 3000 }])).toBe(5000);
  });
  it("er null uten avlesninger", () => {
    expect(naavaerendeKm([])).toBeNull();
  });
});

describe("kjortKm", () => {
  it("trekker fra start_km", () => {
    expect(kjortKm(50_000, 62_500)).toBe(12_500);
  });
  it("kan være 0", () => {
    expect(kjortKm(50_000, 50_000)).toBe(0);
  });
  it("er null når sluttverdi mangler eller er lavere enn start", () => {
    expect(kjortKm(50_000, null)).toBeNull();
    expect(kjortKm(50_000, 40_000)).toBeNull();
  });
});

describe("sisteVerdivurdering", () => {
  it("velger nyeste dato", () => {
    expect(
      sisteVerdivurdering([
        { dato: "2024-01-01", estimertVerdi: 200 },
        { dato: "2025-01-01", estimertVerdi: 100 },
        { dato: "2023-06-01", estimertVerdi: 300 },
      ]),
    ).toBe(100);
  });
  it("er null uten vurderinger", () => {
    expect(sisteVerdivurdering([])).toBeNull();
  });
});

describe("verditap", () => {
  it("solgt bil: kjøpspris − salgspris", () => {
    expect(verditap({ kjopspris: 300_000_00, salgsdato: "2024-01-01", salgspris: 180_000_00, sisteVerdivurdering: 1 })).toBe(
      120_000_00,
    );
  });
  it("solgt bil uten salgspris: ikke beregnet", () => {
    expect(verditap({ kjopspris: 300_000_00, salgsdato: "2024-01-01", salgspris: null, sisteVerdivurdering: 1 })).toBeNull();
  });
  it("aktiv bil: kjøpspris − siste verdivurdering", () => {
    expect(verditap({ kjopspris: 300_000_00, salgsdato: null, salgspris: null, sisteVerdivurdering: 250_000_00 })).toBe(
      50_000_00,
    );
  });
  it("aktiv bil uten verdivurdering: ikke beregnet (null, ikke 0)", () => {
    const v = verditap({ kjopspris: 300_000_00, salgsdato: null, salgspris: null, sisteVerdivurdering: null });
    expect(v).toBeNull();
    expect(v).not.toBe(0);
  });
  it("kan være negativt (verdistigning)", () => {
    expect(verditap({ kjopspris: 100, salgsdato: "2024-01-01", salgspris: 150, sisteVerdivurdering: null })).toBe(-50);
  });
});

describe("driftskostnad og totalkostnad", () => {
  it("summerer oppføringer", () => {
    expect(driftskostnad([{ belop: 100 }, { belop: 250 }])).toBe(350);
    expect(driftskostnad([])).toBe(0);
  });
  it("totalkostnad = verditap + drift", () => {
    expect(totalkostnad(1000, 350)).toBe(1350);
  });
  it("totalkostnad er null når verditap ikke er beregnet", () => {
    expect(totalkostnad(null, 350)).toBeNull();
  });
});

describe("perKm og perMnd", () => {
  it("deler normalt", () => {
    expect(perKm(10_000, 100)).toBe(100);
    expect(perMnd(1200, 12)).toBe(100);
  });
  it("beskytter mot deling på 0 km", () => {
    expect(perKm(10_000, 0)).toBeNull();
    expect(perKm(10_000, null)).toBeNull();
    expect(perKm(0, 0)).toBeNull();
  });
  it("beskytter mot 0 måneder", () => {
    expect(perMnd(1200, 0)).toBeNull();
  });
  it("propagerer null-beløp", () => {
    expect(perKm(null, 100)).toBeNull();
    expect(perMnd(null, 12)).toBeNull();
  });
});

describe("fordelingPerKategori", () => {
  it("grupperer, sorterer og regner andel", () => {
    const f = fordelingPerKategori([
      { kategori: "service", belop: 300 },
      { kategori: "dekk", belop: 600 },
      { kategori: "service", belop: 100 },
    ]);
    expect(f).toEqual([
      { kategori: "dekk", belop: 600, antall: 1, andel: 0.6 },
      { kategori: "service", belop: 400, antall: 2, andel: 0.4 },
    ]);
  });
  it("tom liste gir tom fordeling", () => {
    expect(fordelingPerKategori([])).toEqual([]);
  });
  it("andel er 0 når total er 0", () => {
    expect(fordelingPerKategori([{ kategori: "annet", belop: 0 }])[0]?.andel).toBe(0);
  });
});

describe("kostnadIAar", () => {
  it("tar bare med valgt år", () => {
    expect(
      kostnadIAar(
        [
          { dato: "2025-12-31", belop: 1 },
          { dato: "2026-01-01", belop: 10 },
          { dato: "2026-11-04", belop: 100 },
        ],
        2026,
      ),
    ).toBe(110);
  });
});

describe("bilokonomi", () => {
  const solgt: BilInput = {
    kjopsdato: "2018-03-01",
    kjopspris: 240_000_00,
    startKm: 40_000,
    salgsdato: "2022-03-01",
    salgspris: 120_000_00,
    sluttKm: 100_000,
  };
  const entries = [
    { kategori: "service" as const, belop: 30_000_00, dato: "2019-03-01" },
    { kategori: "dekk" as const, belop: 18_000_00, dato: "2020-10-01" },
  ];

  it("solgt bil: komplett oppsummering", () => {
    const o = bilokonomi(solgt, { entries, avlesninger: [{ km: 99_000 }], verdivurderinger: [] }, "2026-11-04");
    expect(o.aktiv).toBe(false);
    expect(o.erEstimat).toBe(false);
    expect(o.eierperiodeMnd).toBe(48);
    expect(o.kjortKm).toBe(60_000); // bruker slutt_km, ikke høyeste avlesning
    expect(o.verditap).toBe(120_000_00);
    expect(o.driftskostnad).toBe(48_000_00);
    expect(o.totalkostnad).toBe(168_000_00);
    expect(o.orePerKmTotalt).toBe(280); // 2,80 kr/km
    expect(o.orePerKmDrift).toBe(80);
    expect(o.orePerMndTotalt).toBe(3_500_00);
  });

  it("omregistreringsavgift teller i totalen, men ikke i verditap eller drift", () => {
    const data = { entries, avlesninger: [], verdivurderinger: [] };
    const o = bilokonomi({ ...solgt, omregistreringsavgift: 6_000_00 }, data, "2026-11-04");
    expect(o.verditap).toBe(120_000_00);
    expect(o.driftskostnad).toBe(48_000_00);
    expect(o.totalkostnad).toBe(174_000_00);
    expect(o.orePerKmTotalt).toBe(290);
    // Ført som utgift også: ligger alt i driften
    expect(bilokonomi({ ...solgt, omregistreringsavgift: 6_000_00, omregistreringFortSomUtgift: true }, data, "2026-11-04").totalkostnad).toBe(168_000_00);
  });

  it("solgt bil uten slutt_km faller tilbake på høyeste avlesning", () => {
    const o = bilokonomi(
      { ...solgt, sluttKm: null },
      { entries, avlesninger: [{ km: 90_000 }], verdivurderinger: [] },
      "2026-11-04",
    );
    expect(o.kjortKm).toBe(50_000);
  });

  it("aktiv bil uten verdivurdering: drift beregnes, total er ikke beregnet", () => {
    const aktiv: BilInput = { ...solgt, salgsdato: null, salgspris: null, sluttKm: null, kjopsdato: "2024-11-04" };
    const o = bilokonomi(aktiv, { entries, avlesninger: [{ km: 60_000 }], verdivurderinger: [] }, "2026-11-04");
    expect(o.aktiv).toBe(true);
    expect(o.erEstimat).toBe(true);
    expect(o.eierperiodeMnd).toBe(24);
    expect(o.verditap).toBeNull();
    expect(o.totalkostnad).toBeNull();
    expect(o.orePerKmTotalt).toBeNull();
    expect(o.orePerMndTotalt).toBeNull();
    expect(o.driftskostnad).toBe(48_000_00);
    expect(o.orePerKmDrift).toBe(48_000_00 / 20_000);
    expect(o.orePerMndDrift).toBe(2_000_00);
  });

  it("aktiv bil med verdivurdering bruker siste vurdering", () => {
    const aktiv: BilInput = { ...solgt, salgsdato: null, salgspris: null, sluttKm: null };
    const o = bilokonomi(
      aktiv,
      {
        entries: [],
        avlesninger: [{ km: 50_000 }],
        verdivurderinger: [
          { dato: "2025-01-01", estimertVerdi: 150_000_00 },
          { dato: "2026-01-01", estimertVerdi: 140_000_00 },
        ],
      },
      "2026-11-04",
    );
    expect(o.verditap).toBe(100_000_00);
    expect(o.totalkostnad).toBe(100_000_00);
  });

  it("0 km kjørt: ingen kr/km, ingen krasj", () => {
    const ny: BilInput = { ...solgt, salgsdato: null, salgspris: null, sluttKm: null, kjopsdato: "2026-11-04" };
    const o = bilokonomi(
      ny,
      { entries, avlesninger: [{ km: 40_000 }], verdivurderinger: [{ dato: "2026-11-04", estimertVerdi: 240_000_00 }] },
      "2026-11-04",
    );
    expect(o.kjortKm).toBe(0);
    expect(o.orePerKmTotalt).toBeNull();
    expect(o.orePerKmDrift).toBeNull();
    expect(o.eierperiodeMnd).toBe(0);
    expect(o.orePerMndTotalt).toBeNull();
    expect(o.verditap).toBe(0); // reelt 0, ikke "ikke beregnet"
  });

  it("bil uten avlesninger: kjørt km og kr/km er ikke beregnet", () => {
    const aktiv: BilInput = { ...solgt, salgsdato: null, salgspris: null, sluttKm: null };
    const o = bilokonomi(aktiv, { entries, avlesninger: [], verdivurderinger: [] }, "2026-11-04");
    expect(o.naaKm).toBeNull();
    expect(o.kjortKm).toBeNull();
    expect(o.orePerKmDrift).toBeNull();
  });
});

describe("manglende kjøpsopplysninger", () => {
  const uten: BilInput = { kjopsdato: null, kjopspris: null, startKm: null, salgsdato: null, salgspris: null, sluttKm: null };
  it("gir ikke beregnet i stedet for feil tall", () => {
    const o = bilokonomi(uten, { entries: [{ kategori: "service", belop: 1000, dato: "2026-01-01" }], avlesninger: [{ km: 50_000 }], verdivurderinger: [{ dato: "2026-01-01", estimertVerdi: 5 }] }, "2026-11-04");
    expect(o.eierperiodeMnd).toBeNull();
    expect(o.kjortKm).toBeNull();
    expect(o.verditap).toBeNull();
    expect(o.totalkostnad).toBeNull();
    expect(o.orePerMndDrift).toBeNull();
    expect(o.driftskostnad).toBe(1000);
  });
  it("merker kjørte km som anslag når start-km er anslått", () => {
    const o = bilokonomi(
      { ...uten, kjopsdato: "2024-01-01", startKm: 10_000, startKmAnslag: true },
      { entries: [], avlesninger: [{ km: 20_000 }], verdivurderinger: [] },
      "2026-11-04",
    );
    expect(o.kjortKm).toBe(10_000);
    expect(o.kjortKmAnslag).toBe(true);
  });
});
