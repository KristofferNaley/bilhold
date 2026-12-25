import { describe, expect, it } from "vitest";
import {
  byggHandlingsliste,
  regelBudsjett,
  regelForsikringsgrense,
  regelFrister,
  regelImport,
  regelKmAvlesning,
  regelVerdivurdering,
  type HandlingsBil,
} from "./handlingsliste";
import type { PaaminnelseMedForfall } from "./reminders";

const IDAG = "2026-12-20";
const flat = (s: string) => s.replace(/\s/g, " ");

/** Jevn kjøring: `perDag` km per dag i 400 dager frem til `til`. */
function avlesninger(til: string, kmTil: number, perDag: number) {
  const out: { dato: string; km: number }[] = [];
  const t = Date.UTC(+til.slice(0, 4), +til.slice(5, 7) - 1, +til.slice(8, 10));
  for (let i = 400; i >= 0; i -= 20) {
    const d = new Date(t - i * 86_400_000).toISOString().slice(0, 10);
    out.push({ dato: d, km: Math.round(kmTil - i * perDag) });
  }
  return out;
}

describe("regelForsikringsgrense", () => {
  const base = { vehicleId: 1, fornyelse: "2027-03-01", idag: IDAG };
  it("gir «19 184 av 20 000 km siste 12 mnd» ved 96 %", () => {
    // 19 184 km på 365 dager
    const avl = [
      { dato: "2025-12-20", km: 10_000 },
      { dato: "2026-12-20", km: 29_184 },
    ];
    const p = regelForsikringsgrense({ ...base, avlesninger: avl, grense: 20_000 })!;
    expect(p).not.toBeNull();
    expect(flat(p.tekst)).toContain("19 184 av 20 000 km siste 12 mnd");
    expect(p.knapp.href).toBe("/biler/1?rediger=forsikring");
  });
  it("er oransje når grensen nås før fornyelse, ellers blå", () => {
    // Treg vinter, rask resten: 96 % siste 12 mnd, men mesteparten kjørt i inneværende forsikringsår
    const avl = [
      { dato: "2025-12-20", km: 10_000 },
      { dato: "2026-03-01", km: 10_500 },
      { dato: "2026-12-20", km: 29_184 },
    ];
    const na = regelForsikringsgrense({ ...base, avlesninger: avl, grense: 20_000, fornyelse: "2027-03-01" })!;
    expect(na.alvor).toBe("na");
    expect(flat(na.tekst)).toContain("Grensen nås ca.");
    const bor = regelForsikringsgrense({ ...base, avlesninger: avl, grense: 20_000, fornyelse: "2027-01-05" })!;
    expect(bor.alvor).toBe("bor"); // fornyes før grensen nås
  });
  it("utløses ikke under 90 %", () => {
    const avl = [
      { dato: "2025-12-20", km: 10_000 },
      { dato: "2026-12-20", km: 27_999 }, // 17 999 = 89,995 %
    ];
    expect(regelForsikringsgrense({ ...base, avlesninger: avl, grense: 20_000 })).toBeNull();
  });
  it("utløses nøyaktig på 90 %", () => {
    const avl = [
      { dato: "2025-12-20", km: 10_000 },
      { dato: "2026-12-20", km: 28_000 },
    ];
    expect(regelForsikringsgrense({ ...base, avlesninger: avl, grense: 20_000 })).not.toBeNull();
  });
  it("utløses ikke uten grense eller uten 12 mnd data", () => {
    const avl = [
      { dato: "2025-12-20", km: 10_000 },
      { dato: "2026-12-20", km: 29_184 },
    ];
    expect(regelForsikringsgrense({ ...base, avlesninger: avl, grense: null })).toBeNull();
    expect(regelForsikringsgrense({ ...base, avlesninger: [{ dato: "2026-06-01", km: 1000 }, { dato: "2026-12-20", km: 21_000 }], grense: 20_000 })).toBeNull();
  });
  it("er oransje og «over» når grensen er passert", () => {
    const avl = [
      { dato: "2025-12-20", km: 10_000 },
      { dato: "2026-12-20", km: 31_000 },
    ];
    const p = regelForsikringsgrense({ ...base, avlesninger: avl, grense: 20_000 })!;
    expect(p.alvor).toBe("na");
    expect(p.tittel).toMatch(/Over/);
  });
});

describe("regelBudsjett", () => {
  const base = { vehicleId: 1, brukt: { samlet: 0, hendelse: 0, lopende: 0 } };
  it("varsler at neste års budsjett mangler fra 1. desember, ikke før", () => {
    expect(regelBudsjett({ ...base, idag: "2026-12-01", budsjetter: [] }).map((p) => p.id)).toEqual(["budsjett-mangler-1-2027"]);
    expect(regelBudsjett({ ...base, idag: "2026-11-30", budsjetter: [] })).toEqual([]);
    expect(regelBudsjett({ ...base, idag: "2026-12-20", budsjetter: [{ aar: 2027, type: null, belop: 1 }] })).toEqual([]);
  });
  it("gir blå ved 80 % og oransje ved 100 %", () => {
    const b = [{ aar: 2026, type: null, belop: 100_000 }];
    expect(regelBudsjett({ ...base, idag: "2026-06-01", budsjetter: b, brukt: { samlet: 79_999, hendelse: 0, lopende: 0 } })).toEqual([]);
    expect(regelBudsjett({ ...base, idag: "2026-06-01", budsjetter: b, brukt: { samlet: 80_000, hendelse: 0, lopende: 0 } })[0]!.alvor).toBe("bor");
    expect(regelBudsjett({ ...base, idag: "2026-06-01", budsjetter: b, brukt: { samlet: 100_000, hendelse: 0, lopende: 0 } })[0]!.alvor).toBe("na");
  });
  it("sjekker budsjett per kostnadstype mot riktig sum", () => {
    const b = [{ aar: 2026, type: "lopende" as const, belop: 50_000 }];
    const p = regelBudsjett({ ...base, idag: "2026-06-01", budsjetter: b, brukt: { samlet: 999_999, hendelse: 999_999, lopende: 45_000 } });
    expect(p).toHaveLength(1);
    expect(p[0]!.id).toContain("lopende");
  });
  it("ignorerer andre års budsjett", () => {
    expect(regelBudsjett({ ...base, idag: "2026-06-01", budsjetter: [{ aar: 2025, type: null, belop: 1 }], brukt: { samlet: 100, hendelse: 0, lopende: 0 } })).toEqual([]);
  });
});

describe("regelVerdivurdering", () => {
  it("mangler → punkt", () => expect(regelVerdivurdering({ vehicleId: 1, sisteVurdering: null, idag: IDAG })!.tittel).toMatch(/mangler/));
  it("over 12 mnd gammel → punkt", () => expect(regelVerdivurdering({ vehicleId: 1, sisteVurdering: "2025-12-19", idag: IDAG })).not.toBeNull());
  it("akkurat 12 mnd eller nyere → ingen", () => {
    expect(regelVerdivurdering({ vehicleId: 1, sisteVurdering: "2025-12-20", idag: IDAG })).toBeNull();
    expect(regelVerdivurdering({ vehicleId: 1, sisteVurdering: "2026-10-01", idag: IDAG })).toBeNull();
  });
});

describe("regelImport", () => {
  it("dekker hele forrige måned → ingen", () => {
    expect(regelImport({ vehicleId: 1, dekkerTil: "2026-11-30", idag: IDAG })).toBeNull();
    expect(regelImport({ vehicleId: 1, dekkerTil: "2026-12-15", idag: IDAG })).toBeNull();
  });
  it("dekker ikke hele forrige måned → punkt", () => {
    const p = regelImport({ vehicleId: 1, dekkerTil: "2026-11-29", idag: IDAG })!;
    expect(p.alvor).toBe("bor");
    expect(p.knapp.href).toContain("bompenger");
  });
  it("tidlig i januar gjelder desember", () => {
    expect(regelImport({ vehicleId: 1, dekkerTil: "2026-11-30", idag: "2027-01-05" })).not.toBeNull();
    expect(regelImport({ vehicleId: 1, dekkerTil: "2026-12-31", idag: "2027-01-05" })).toBeNull();
  });
  it("uten import eller bomdata → ingen punkt", () => expect(regelImport({ vehicleId: 1, dekkerTil: null, idag: IDAG })).toBeNull());
});

function forfall(type: string, dager: number | null, status: "forfalt" | "snart" | "ok", km: number | null = null): PaaminnelseMedForfall<unknown> {
  return {
    paaminnelse: null,
    type,
    forfall: { status, nesteKm: null, gjenstaarKm: km, nesteDato: dager == null ? null : "2027-01-15", gjenstaarDager: dager },
  };
}

describe("regelFrister", () => {
  it("forfalt = oransje, innen terskel = blå, og neste frist utenfor terskel = grå", () => {
    const p = regelFrister({
      vehicleId: 1,
      idag: IDAG,
      fristDager: 30,
      forfall: [forfall("service", -3, "forfalt"), forfall("eu_kontroll", 20, "snart"), forfall("dekkskift", 90, "ok")],
    });
    expect(p.map((x) => [x.id, x.alvor])).toEqual([
      ["frist-1-service", "na"],
      ["frist-1-eu_kontroll", "bor"],
      ["neste-frist-1", "info"],
    ]);
  });
  it("følger konfigurerbart antall dager", () => {
    const f = [forfall("eu_kontroll", 45, "ok")];
    expect(regelFrister({ vehicleId: 1, idag: IDAG, fristDager: 30, forfall: f }).map((x) => x.alvor)).toEqual(["info"]);
    expect(regelFrister({ vehicleId: 1, idag: IDAG, fristDager: 60, forfall: f }).map((x) => x.alvor)).toEqual(["bor"]);
  });
  it("viser neste frist som info selv når ingenting haster", () => {
    const p = regelFrister({ vehicleId: 1, idag: IDAG, fristDager: 30, forfall: [forfall("eu_kontroll", 200, "ok")] });
    expect(p).toHaveLength(1);
    expect(p[0]!.alvor).toBe("info");
  });
  it("ingen frister gir tom liste", () => expect(regelFrister({ vehicleId: 1, idag: IDAG, fristDager: 30, forfall: [] })).toEqual([]));
  it("tar med km-baserte «snart»", () => {
    const p = regelFrister({ vehicleId: 1, idag: IDAG, fristDager: 30, forfall: [forfall("service", null, "snart", 800)] });
    expect(p[0]!.alvor).toBe("bor");
    expect(flat(p[0]!.tekst)).toContain("800 km igjen");
  });
});

describe("regelKmAvlesning", () => {
  it("60 dager er greit, 61 er for gammelt", () => {
    expect(regelKmAvlesning({ vehicleId: 1, sisteAvlesning: "2026-10-21", idag: IDAG })).toBeNull(); // 60 dager
    expect(regelKmAvlesning({ vehicleId: 1, sisteAvlesning: "2026-10-20", idag: IDAG })).not.toBeNull(); // 61 dager
  });
  it("ingen avlesninger gir punkt", () => expect(regelKmAvlesning({ vehicleId: 1, sisteAvlesning: null, idag: IDAG })).not.toBeNull());
});

describe("byggHandlingsliste", () => {
  const bil: HandlingsBil = {
    vehicleId: 1,
    avlesninger: [
      { dato: "2025-12-01", km: 10_000 },
      { dato: "2026-12-18", km: 29_900 },
    ],
    forsikringKmGrense: 20_000,
    forsikringFornyelse: "2027-03-01",
    budsjetter: [],
    brukt: { samlet: 0, hendelse: 0, lopende: 0 },
    sisteVurdering: "2026-09-01",
    importDekkerTil: "2026-11-30",
    forfall: [forfall("eu_kontroll", 400, "ok")],
  };
  it("sorterer oransje → blå → grå", () => {
    const l = byggHandlingsliste(bil, { idag: IDAG, fristDager: 30 });
    const rang = { na: 0, bor: 1, info: 2 } as const;
    expect(l.map((p) => rang[p.alvor])).toEqual([...l.map((p) => rang[p.alvor])].sort());
    expect(l[0]!.id).toBe("forsikring-km-1");
    expect(l.at(-1)!.alvor).toBe("info");
  });
});
