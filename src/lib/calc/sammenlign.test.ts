import { describe, expect, it } from "vitest";
import { bilokonomi } from "./index";
import { bilKolonne, energiPerAar, kandidatKolonne, type KandidatInput } from "./sammenlign";

const idag = "2026-12-20";
const bilData = (o: Partial<Parameters<typeof bilokonomi>[0]> = {}, vurderinger: { dato: string; estimertVerdi: number }[] = []) =>
  bilokonomi(
    { kjopsdato: "2024-12-20", kjopspris: 40_000_000, startKm: 10_000, salgsdato: null, salgspris: null, sluttKm: null, ...o },
    { entries: [{ kategori: "service", belop: 2_400_000, dato: "2025-05-01" }], avlesninger: [{ km: 10_000 }, { km: 40_000 }], verdivurderinger: vurderinger },
    idag,
  );

describe("bilKolonne", () => {
  it("regner verditap per år og kr/km totalt når verdivurdering finnes", () => {
    const k = bilKolonne({ id: 1, navn: "Elbil A", kjopspris: 40_000_000, kjopsdato: "2024-12-20", okonomi: bilData({}, [{ dato: "2026-12-01", estimertVerdi: 30_000_000 }]), kmEstimat: { kmPerAar: 15_000, grunnlag: "siste_12_mnd", fraDato: "", tilDato: "", km: 15000, dager: 365 } });
    expect(k.verditapPerAar.verdi).toBe(5_000_000); // 10 mill øre på 2 år
    expect(k.krPerKmTotalt.verdi).not.toBeNull();
    expect(k.storsteKategori).toBe("service");
  });
  it("gir «ikke beregnet» (null, aldri 0) uten verdivurdering på aktiv bil", () => {
    const k = bilKolonne({ id: 1, navn: "Elbil A", kjopspris: 40_000_000, kjopsdato: "2024-12-20", okonomi: bilData(), kmEstimat: null });
    expect(k.verditapPerAar).toEqual({ verdi: null, mangler: "verdivurdering" });
    expect(k.krPerKmTotalt).toEqual({ verdi: null, mangler: "verdivurdering" });
    expect(k.kmPerAar).toEqual({ verdi: null, mangler: "km" });
  });
  it("mangler salgspris på solgt bil gir «salgspris»", () => {
    const o = bilData({ salgsdato: "2026-06-01", salgspris: null, sluttKm: 40_000 });
    const k = bilKolonne({ id: 2, navn: "Bil B", kjopspris: 40_000_000, kjopsdato: "2024-12-20", okonomi: o, kmEstimat: null });
    expect(k.verditapPerAar).toEqual({ verdi: null, mangler: "salgspris" });
  });
  it("mangler kjøpspris og kjøpsdato gir egne mangler", () => {
    const o = bilData({ kjopsdato: null, kjopspris: null });
    const k = bilKolonne({ id: 3, navn: "X", kjopspris: null, kjopsdato: null, okonomi: o, kmEstimat: null });
    expect(k.kjopspris).toEqual({ verdi: null, mangler: "kjopspris" });
    expect(k.driftPerMnd).toEqual({ verdi: null, mangler: "kjopsdato" });
  });
});

describe("kandidatKolonne", () => {
  const bruk = { kmPerAar: 15_000, bomPerAar: 600_000, parkeringPerAar: 100_000, egenOrePerKwh: 200 };
  const elbil: KandidatInput = { id: 1, navn: "Ioniq 5", pris: 45_000_000, forsikringPerAar: 800_000, verditapPerAar: 4_500_000, forbruk: 18, forbrukEnhet: "kwh_per_100km", energipris: null };
  it("bruker egen kr/kWh for elbil og regner drift og kr/km", () => {
    expect(energiPerAar(elbil, bruk)).toBe(540_000); // 18 kWh/100 km × 15 000 km × 2 kr
    const k = kandidatKolonne(elbil, bruk);
    expect(k.type).toBe("kandidat");
    expect(k.driftPerMnd.verdi).toBe(Math.round((800_000 + 540_000 + 600_000 + 100_000) / 12));
    expect(k.krPerKmDrift.verdi).toBe(Math.round(2_040_000 / 15_000));
    expect(k.krPerKmTotalt.verdi).toBe(Math.round((2_040_000 + 4_500_000) / 15_000));
  });
  it("l/mil krever energipris, ellers ikke beregnet", () => {
    const bensin: KandidatInput = { ...elbil, forbruk: 0.6, forbrukEnhet: "l_per_mil", energipris: null };
    expect(energiPerAar(bensin, bruk)).toBeNull();
    expect(kandidatKolonne(bensin, bruk).krPerKmDrift).toEqual({ verdi: null, mangler: "kandidat" });
    expect(energiPerAar({ ...bensin, energipris: 2200 }, bruk)).toBe(Math.round(0.6 * 1500 * 2200));
  });
  it("uten km fra egen bruk blir kr/km ikke beregnet", () => {
    const k = kandidatKolonne(elbil, { ...bruk, kmPerAar: null });
    expect(k.kmPerAar).toEqual({ verdi: null, mangler: "km" });
    expect(k.krPerKmDrift.verdi).toBeNull();
  });
  it("uten forsikring blir drift ikke beregnet (ikke bare uten forsikringen)", () => {
    expect(kandidatKolonne({ ...elbil, forsikringPerAar: null }, bruk).driftPerMnd.verdi).toBeNull();
  });
});
