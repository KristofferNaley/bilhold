import { describe, expect, it } from "vitest";
import { aarsbelop, manglendePerioder, perioderIVindu, perioderTil } from "./gjentakende";

const post = { frekvens: "maanedlig" as const, startDato: "2026-01-31", sluttDato: null, aktiv: true };

describe("perioderTil", () => {
  it("lager én periode per måned fra startdato til i dag, uten dagdrift", () => {
    expect(perioderTil(post, "2026-05-31")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
  });
  it("lager en periode når den starter, ikke dagen før", () => {
    expect(perioderTil({ ...post, startDato: "2026-12-21" }, "2026-12-20")).toEqual([]);
    expect(perioderTil({ ...post, startDato: "2026-12-20" }, "2026-12-20")).toEqual(["2026-12-20"]);
  });
  it("støtter kvartalsvis og årlig", () => {
    expect(perioderTil({ ...post, frekvens: "kvartalsvis", startDato: "2026-01-15" }, "2026-12-20")).toEqual(["2026-01-15", "2026-04-15", "2026-07-15", "2026-10-15"]);
    expect(perioderTil({ ...post, frekvens: "aarlig", startDato: "2024-03-01" }, "2026-12-20")).toEqual(["2024-03-01", "2025-03-01", "2026-03-01"]);
  });
  it("stopper ved sluttdato (inkludert)", () => {
    expect(perioderTil({ ...post, startDato: "2026-01-01", sluttDato: "2026-03-01" }, "2026-12-20")).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
    expect(perioderTil({ ...post, startDato: "2026-01-01", sluttDato: "2026-02-28" }, "2026-12-20")).toEqual(["2026-01-01", "2026-02-01"]);
  });
  it("lager ingenting for inaktive poster", () => expect(perioderTil({ ...post, aktiv: false }, "2026-12-20")).toEqual([]));
});

describe("manglendePerioder (idempotens)", () => {
  it("gir bare det som ikke finnes, og ingenting ved andre kjøring", () => {
    const p = { ...post, startDato: "2026-10-01" };
    const forste = manglendePerioder(p, [], "2026-12-20");
    expect(forste).toEqual(["2026-10-01", "2026-11-01", "2026-12-01"]);
    expect(manglendePerioder(p, forste, "2026-12-20")).toEqual([]);
    expect(manglendePerioder(p, ["2026-10-01"], "2026-12-20")).toEqual(["2026-11-01", "2026-12-01"]);
  });
  it("tar igjen perioder som ble hoppet over (containeren var nede)", () => {
    expect(manglendePerioder({ ...post, startDato: "2026-01-01" }, ["2026-01-01", "2026-02-01", "2026-05-01"], "2026-06-10")).toEqual(["2026-03-01", "2026-04-01", "2026-06-01"]);
  });
});

describe("aarsbelop og vindu", () => {
  it("regner om til år", () => {
    expect(aarsbelop(100, "maanedlig")).toBe(1200);
    expect(aarsbelop(100, "kvartalsvis")).toBe(400);
    expect(aarsbelop(100, "aarlig")).toBe(100);
  });
  it("finner perioder som starter de neste dagene (eksklusiv i dag)", () => {
    const p = { ...post, startDato: "2026-01-01" };
    expect(perioderIVindu(p, "2026-12-20", "2027-03-20")).toEqual(["2027-01-01", "2027-02-01", "2027-03-01"]);
    expect(perioderIVindu({ ...p, sluttDato: "2027-01-31" }, "2026-12-20", "2027-03-20")).toEqual(["2027-01-01"]);
  });
});
