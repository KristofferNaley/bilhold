import { describe, expect, it } from "vitest";
import { TOMT_FILTER, filtrer } from "./dokumentfilter";

const rad = (vehicleId: number, leverandor: string | null, dokumentDato: string | null, dokumenttype: string | null) => ({ vehicleId, regnr: `EV${vehicleId}`, navn: "Dok", originalnavn: "scan.pdf", leverandor, dokumentDato, dokumenttype });
const rader = [rad(1, "Eksempelverksted AS", "2025-01-15", "service"), rad(1, "EKSEMPELVERKSTED AS", "2024-01-24", "kvittering"), rad(2, null, null, null)];

describe("filtrer", () => {
  it("viser alt uten filter", () => expect(filtrer(rader, TOMT_FILTER)).toHaveLength(3));
  it("slår sammen leverandører uansett store og små bokstaver", () => {
    expect(filtrer(rader, { ...TOMT_FILTER, leverandor: "eksempelverksted as" })).toHaveLength(2);
  });
  it("kombinerer bil, år, type og søk", () => {
    expect(filtrer(rader, { ...TOMT_FILTER, bil: "1", aar: "2025", type: "service", sok: "verksted ev1" })).toEqual([rader[0]]);
    expect(filtrer(rader, { ...TOMT_FILTER, aar: "uten", type: "" })).toEqual([rader[2]]);
  });
  it("kan se bort fra ett felt", () => expect(filtrer(rader, { ...TOMT_FILTER, type: "service" }, "type")).toHaveLength(3));
});
