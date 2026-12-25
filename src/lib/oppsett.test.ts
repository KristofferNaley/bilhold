import { describe, expect, it } from "vitest";
import { hashOppsettskode, lagOppsettskode } from "./oppsettskode";

describe("engangskode", () => {
  it("har fire grupper uten tegn som ligner på hverandre", () => {
    expect(lagOppsettskode()).toMatch(/^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/);
  });
  it("godtar små bokstaver, mellomrom og manglende bindestrek", () => {
    const k = lagOppsettskode();
    expect(hashOppsettskode(` ${k.toLowerCase().replaceAll("-", " ")} `)).toBe(hashOppsettskode(k));
  });
});
