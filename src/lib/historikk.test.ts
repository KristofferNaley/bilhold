import { describe, expect, it } from "vitest";
import { byggHistorikk } from "./historikk";
import type { Dokumenttype, Kategori } from "./kategorier";

const e = (id: number, kategori: Kategori, dato: string) => ({ id, kategori, dato, km: null });
const d = (id: number, dokumenttype: Dokumenttype | null, dokumentDato: string | null, entryId: number | null = null) => ({ id, entryId, dokumenttype, dokumentDato, km: null });

describe("byggHistorikk", () => {
  const entries = [e(1, "eu_kontroll", "2025-03-01"), e(2, "bompenger", "2025-04-01")];

  it("legger dokumenter på utgiften ved kobling eller samme dato", () => {
    const r = byggHistorikk(entries, [d(1, null, null, 1), d(2, "kontrollseddel", "2025-03-01")]);
    expect(r.grupper).toHaveLength(1);
    expect(r.grupper[0]!.rader).toHaveLength(1);
    expect(r.grupper[0]!.rader[0]!.dokumenter.map((x) => x.id)).toEqual([1, 2]);
  });
  it("gir frittstående servicepapirer egne rader, nyeste først og udaterte sist", () => {
    const r = byggHistorikk(entries, [d(1, "service", null), d(2, "service", "2024-01-01"), d(3, "servicehefte", "2025-01-01")]);
    expect(r.grupper.find((g) => g.navn === "Service")!.rader.map((x) => x.dokumenter[0]!.id)).toEqual([3, 2, 1]);
  });
  it("utelater kontrakter, forsikring, bilbilder og kvitteringer for løpende kostnader", () => {
    const r = byggHistorikk(entries, [d(1, "kjopekontrakt", null), d(2, "salgskontrakt", null), d(3, "forsikring", null), d(4, null, null), d(5, "kvittering", null, 2), d(6, "tilstandsrapport", "2025-01-01")]);
    expect(r.ovrige.map((x) => x.id)).toEqual([6]);
  });
});
