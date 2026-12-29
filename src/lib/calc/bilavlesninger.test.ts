import { describe, expect, it } from "vitest";
import { medBilavlesninger, sikreAvlesninger, type KmBil } from "./bilavlesninger";

const bil: KmBil = { kjopsdato: "2024-01-10", startKm: 10_000, startKmAnslag: false, salgsdato: null, sluttKm: null, sluttKmAnslag: false, avslutning: null };
const rad = (id: number, dato: string, km: number, kilde: "manuell" | "oppforing" | "dokument" = "manuell") => ({ id, dato, km, kilde });
const kort = (l: { dato: string; km: number; kilde: string }[]) => l.map((a) => [a.dato, a.km, a.kilde]);

describe("km ved kjøp og salg som avlesninger", () => {
  it("viser kjøp og salg med egen kilde, nyeste først", () => {
    const solgt: KmBil = { ...bil, salgsdato: "2025-01-10", sluttKm: 20_000, avslutning: "solgt" };
    expect(kort(medBilavlesninger(solgt, [rad(1, "2024-06-01", 15_000)]))).toEqual([
      ["2025-01-10", 20_000, "salg"],
      ["2024-06-01", 15_000, "manuell"],
      ["2024-01-10", 10_000, "kjop"],
    ]);
    expect(medBilavlesninger({ ...solgt, avslutning: "vraket" }, [])[0]!.kilde).toBe("vraking");
  });
  it("viser ikke samme måling to ganger", () => {
    expect(kort(medBilavlesninger(bil, [rad(1, "2024-01-10", 10_000), rad(2, "2024-01-10", 10_050)]))).toEqual([
      ["2024-01-10", 10_050, "manuell"],
      ["2024-01-10", 10_000, "kjop"],
    ]);
  });
  it("trenger både dato og km", () => {
    expect(medBilavlesninger({ ...bil, kjopsdato: null }, [])).toEqual([]);
    expect(medBilavlesninger({ ...bil, startKm: null }, [])).toEqual([]);
  });
  it("viser anslag, men holder dem utenfor beregningene", () => {
    const anslag = { ...bil, startKmAnslag: true };
    expect(medBilavlesninger(anslag, [])).toMatchObject([{ kilde: "kjop", anslag: true }]);
    expect(sikreAvlesninger(medBilavlesninger(anslag, []))).toEqual([]);
    // Et dokument med samme tall bekrefter anslaget
    expect(sikreAvlesninger(medBilavlesninger(anslag, [rad(1, "2024-01-10", 10_000, "dokument")]))).toHaveLength(1);
  });
});
