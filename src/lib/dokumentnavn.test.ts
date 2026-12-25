import { describe, expect, it } from "vitest";
import { dokumentNavn } from "./dokumentnavn";
import { dato } from "./format";

const d = { tittel: null, dokumenttype: "kontrollseddel", dokumentDato: "2026-03-14", originalnavn: "scan.pdf", regnr: "EV10001" };

describe("dokumentNavn", () => {
  it("lager navn av type, regnr og dato", () => {
    expect(dokumentNavn(d)).toBe(`EU-kontroll · EV10001 · ${dato("2026-03-14")}`);
  });
  it("eget navn vinner", () => {
    expect(dokumentNavn({ ...d, tittel: "Godkjent uten anmerkninger" })).toBe("Godkjent uten anmerkninger");
  });
  it("bruker filnavnet når type eller dato mangler", () => {
    expect(dokumentNavn({ ...d, dokumentDato: null })).toBe("scan.pdf");
    expect(dokumentNavn({ ...d, dokumenttype: null })).toBe("scan.pdf");
  });
});
