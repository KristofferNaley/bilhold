/** Nøkkeltall til forsiden og bilsiden. Rene funksjoner; beløp i øre, datoer som ÅÅÅÅ-MM-DD. */
import { leggTilMnd } from "../dato";
import type { DatoPresisjon, Kategori } from "../kategorier";

interface Rad {
  kategori: Kategori;
  dato: string;
  datoPresisjon?: DatoPresisjon;
  belop: number;
}

const sum = (r: ReadonlyArray<{ belop: number }>) => r.reduce((a, x) => a + x.belop, 0);
const samme = (idag: string, aarForskyvning: number) => `${Number(idag.slice(0, 4)) + aarForskyvning}${idag.slice(4)}`;

/**
 * Drift hittil i år og hittil samme dato i fjor, og endringen i prosent.
 * `endringProsent` er null når det ikke finnes noe å sammenligne med i fjor.
 */
export function driftMotFjor(rader: ReadonlyArray<Rad>, idag: string): { iAar: number; iFjor: number; endringProsent: number | null } {
  const aar = idag.slice(0, 4);
  const fjor = String(Number(aar) - 1);
  // 29. februar i fjor finnes ikke alltid; da brukes 28.
  const fjorDato = samme(idag, -1) === `${fjor}-02-29` ? `${fjor}-02-28` : samme(idag, -1);
  const iAar = sum(rader.filter((r) => r.dato.startsWith(`${aar}-`) && r.dato <= idag));
  const iFjor = sum(rader.filter((r) => r.dato.startsWith(`${fjor}-`) && r.dato <= fjorDato));
  return { iAar, iFjor, endringProsent: iFjor > 0 ? ((iAar - iFjor) / iFjor) * 100 : null };
}

/** Snitt per måned for én kategori de siste 12 månedene (dag- og månedspresisjon), delt på 12. `null` uten oppføringer. */
export function snittPerMaaned12(rader: ReadonlyArray<Rad>, kategori: Kategori, idag: string): number | null {
  const fra = leggTilMnd(idag, -12);
  const d = rader.filter((r) => r.kategori === kategori && (r.datoPresisjon ?? "dag") !== "aar" && (r.datoPresisjon ?? "dag") !== "eierperiode" && r.dato > fra && r.dato <= idag);
  return d.length === 0 ? null : Math.round(sum(d) / 12);
}

/** Lading hittil i år: sum, kWh og snitt kr/kWh (øre per kWh). */
export function ladingIAar(rader: ReadonlyArray<Rad & { kwh?: number | null }>, aar: string): { belop: number; kwh: number; orePerKwh: number | null; antall: number } {
  const d = rader.filter((r) => r.kategori === "lading" && r.dato.startsWith(`${aar}-`));
  const kwh = d.reduce((a, r) => a + (r.kwh ?? 0), 0);
  // Snittet bruker bare oppføringer som har kWh, ellers blir det feil
  const medKwh = d.filter((r) => (r.kwh ?? 0) > 0);
  const kwhMed = medKwh.reduce((a, r) => a + (r.kwh ?? 0), 0);
  return { belop: sum(d), kwh, orePerKwh: kwhMed > 0 ? Math.round(sum(medKwh) / kwhMed) : null, antall: d.length };
}
