import { describe, it, expect } from "vitest";
import { fordelPaaAar, kostnadPerAar } from "./perAar";

describe("fordelPaaAar", () => {
  it("deler en periode over år etter antall dager", () => {
    const f = fordelPaaAar("2023-07-02", "2024-07-01"); // 366 dager inkl. 2024-02-29
    expect([...f.keys()]).toEqual([2023, 2024]);
    expect(f.get(2023)! + f.get(2024)!).toBeCloseTo(1);
    expect(f.get(2023)).toBeCloseTo(183 / 366);
  });
  it("én dag i ett år", () => {
    expect(fordelPaaAar("2025-03-03", "2025-03-03")).toEqual(new Map([[2025, 1]]));
  });
});

describe("kostnadPerAar", () => {
  const idag = "2026-11-04";
  const biler = [
    { id: 1, kjopsdato: "2024-01-01", salgsdato: "2025-12-31", verditap: 73_000_00 }, // solgt, 2 år
    { id: 2, kjopsdato: "2026-01-01", salgsdato: null, verditap: null }, // aktiv uten vurdering
    { id: 3, kjopsdato: null, salgsdato: null, verditap: null }, // mangler kjøpsdato
  ];

  it("plasserer daterte og anslåtte utgifter i sitt år", () => {
    const r = kostnadPerAar(
      biler,
      [
        { vehicleId: 1, dato: "2024-05-10", datoPresisjon: "dag", belop: 1000 },
        { vehicleId: 1, dato: "2025-03-01", datoPresisjon: "maaned", belop: 500 },
        { vehicleId: 2, dato: "2026-01-01", datoPresisjon: "aar", belop: 200 },
      ],
      idag,
    );
    const aar = Object.fromEntries(r.aar.map((x) => [x.aar, x]));
    expect(aar[2024]!.drift).toBe(1000);
    expect(aar[2024]!.driftAnslatt).toBe(0);
    expect(aar[2025]!.driftAnslatt).toBe(500);
    expect(aar[2026]!.drift).toBe(200);
    expect(r.aar.map((x) => x.aar)).toEqual([2026, 2025, 2024]); // nyeste først
  });

  it("fordeler eierperiode-utgifter og verditap over eierperioden", () => {
    const r = kostnadPerAar(biler, [{ vehicleId: 1, dato: "2024-01-01", datoPresisjon: "eierperiode", belop: 731 }], idag);
    const aar = Object.fromEntries(r.aar.map((x) => [x.aar, x]));
    expect(aar[2024]!.drift).toBeCloseTo(366); // 2024 er skuddår
    expect(aar[2025]!.drift).toBeCloseTo(365);
    expect(aar[2024]!.verditap + aar[2025]!.verditap).toBeCloseTo(73_000_00);
    expect(aar[2024]!.verditapEstimat).toBe(false);
  });

  it("legger eierperiode-utgift uten kjøpsdato i ufordelt", () => {
    const r = kostnadPerAar(biler, [{ vehicleId: 3, dato: "2020-01-01", datoPresisjon: "eierperiode", belop: 999 }], idag);
    expect(r.ufordelt).toBe(999);
  });

  it("legger omregistreringsavgiften i kjøpsåret, eller i ufordelt uten kjøpsdato", () => {
    const r = kostnadPerAar(
      [
        { id: 1, kjopsdato: "2024-06-01", salgsdato: null, verditap: null, avgift: 5000 },
        { id: 2, kjopsdato: null, salgsdato: null, verditap: null, avgift: 700 },
      ],
      [{ vehicleId: 1, dato: "2024-07-01", datoPresisjon: "dag", belop: 100 }],
      idag,
    );
    expect(r.aar).toHaveLength(1);
    expect(r.aar[0]).toMatchObject({ aar: 2024, drift: 100, verditap: 0, avgift: 5000, totalt: 5100 });
    expect(r.ufordelt).toBe(700);
  });

  it("merker verditap for aktiv bil som estimat", () => {
    const r = kostnadPerAar([{ id: 9, kjopsdato: "2026-01-01", salgsdato: null, verditap: 10_000 }], [], idag);
    expect(r.aar[0]).toMatchObject({ aar: 2026, verditapEstimat: true });
    expect(r.aar[0]!.verditap).toBeCloseTo(10_000);
  });
});
