import { describe, expect, it } from "vitest";
import { avtalerMedKm, fornyelseFor, gjeldendeAvtale, type AvtalePeriode } from "./avtaler";

const avtale = (id: number, fraDato: string | null, tilDato: string | null, x: Partial<AvtalePeriode> = {}): AvtalePeriode => ({ id, fraDato, tilDato, startKm: null, sluttKm: null, fornyelse: null, ...x });
// 10 km/dag
const avl = [{ dato: "2026-01-01", km: 1000 }, { dato: "2026-04-11", km: 2000 }];

describe("gjeldendeAvtale", () => {
  const a = avtale(1, "2025-03-01", "2026-01-31");
  const b = avtale(2, "2026-02-01", null);
  it("bytter på datoen den nye starter", () => {
    expect(gjeldendeAvtale([a, b], "2026-01-31")?.id).toBe(1);
    expect(gjeldendeAvtale([a, b], "2026-02-01")?.id).toBe(2);
  });
  it("gir null før første og etter siste avtale", () => {
    expect(gjeldendeAvtale([a], "2025-02-28")).toBeNull();
    expect(gjeldendeAvtale([a], "2026-02-01")).toBeNull();
  });
});

describe("avtalerMedKm", () => {
  it("leser km ved byttet av avlesningene, likt for slutt og neste start", () => {
    const [ny, gammel] = avtalerMedKm([avtale(1, "2026-01-01", "2026-01-31"), avtale(2, "2026-02-01", null)], avl, "2026-04-11");
    expect(gammel).toMatchObject({ status: "avsluttet", start: { km: 1000, anslag: false }, slutt: { km: 1310, anslag: true }, kjort: 310 });
    expect(ny).toMatchObject({ status: "gjeldende", start: { km: 1310, anslag: true }, slutt: null, kjort: 690 });
  });
  it("oppgitt km ved byttet gjelder for begge avtaler som henger sammen", () => {
    const [, gammel] = avtalerMedKm([avtale(1, "2026-01-01", "2026-01-31"), avtale(2, "2026-02-01", null, { startKm: 1400 })], avl, "2026-04-11");
    expect(gammel!.slutt).toEqual({ km: 1400, anslag: false });
    const [ny] = avtalerMedKm([avtale(1, "2026-01-01", "2026-01-31", { sluttKm: 1350 }), avtale(2, "2026-02-01", null)], avl, "2026-04-11");
    expect(ny!.start).toEqual({ km: 1350, anslag: false });
    const [, hull] = avtalerMedKm([avtale(1, "2026-01-01", "2026-01-31"), avtale(2, "2026-02-10", null, { startKm: 1400 })], avl, "2026-04-11");
    expect(hull!.slutt).toEqual({ km: 1310, anslag: true });
  });
  it("en kommende avtale og en avtale uten avlesninger får ingen oppdiktede km", () => {
    const [ny, naa] = avtalerMedKm([avtale(1, "2026-01-01", "2026-05-31"), avtale(2, "2026-06-01", null)], avl, "2026-04-20");
    expect(ny).toMatchObject({ status: "kommende", start: null, slutt: null, kjort: null });
    expect(naa).toMatchObject({ status: "gjeldende", slutt: null, kjort: 1000 });
  });
});

it("fornyelse er ett år etter start når den ikke er oppgitt", () => {
  expect(fornyelseFor({ fraDato: "2026-02-01", fornyelse: null })).toBe("2027-02-01");
  expect(fornyelseFor({ fraDato: "2026-02-01", fornyelse: "2026-09-01" })).toBe("2026-09-01");
  expect(fornyelseFor({ fraDato: null, fornyelse: null })).toBeNull();
});
