/**
 * Kostnader delt i Hendelser og Løpende, og per måned for én kategori.
 * Bompenger og parkering ligger begge under Løpende, men er egne kategorier:
 * `belopPerMaaned` og `belopSiden` ser alltid på nøyaktig én kategori.
 * Rene funksjoner; datoer som ÅÅÅÅ-MM-DD, beløp i øre.
 */
import { KATEGORI_GRUPPE, type DatoPresisjon, type Kategori, type Kostnadsgruppe } from "../kategorier";
import { fordelingPerKategori, sumBelop, type KategoriSum } from "./index";

export interface GruppeSum {
  gruppe: Kostnadsgruppe;
  belop: number;
  antall: number;
  /** Kategoriene i gruppen, størst først. Kategorier uten oppføringer utelates. */
  kategorier: KategoriSum[];
}

export function kostnadPerGruppe(entries: ReadonlyArray<{ kategori: Kategori; belop: number }>): Record<Kostnadsgruppe, GruppeSum> {
  const lag = (gruppe: Kostnadsgruppe): GruppeSum => {
    const deler = entries.filter((e) => KATEGORI_GRUPPE[e.kategori] === gruppe);
    return { gruppe, belop: sumBelop(deler), antall: deler.length, kategorier: fordelingPerKategori(deler) };
  };
  return { hendelse: lag("hendelse"), lopende: lag("lopende") };
}

type MedDato = { kategori: Kategori; dato: string; datoPresisjon: DatoPresisjon; belop: number };

/** Bare oppføringer med dag eller måned kan plasseres i en bestemt måned. */
const harMaaned = (e: { datoPresisjon: DatoPresisjon }) => e.datoPresisjon === "dag" || e.datoPresisjon === "maaned";

export interface MaanedSum {
  /** ÅÅÅÅ-MM */
  maaned: string;
  belop: number;
  antall: number;
}

/** De `antall` siste månedene til og med `tilMaaned` (ÅÅÅÅ-MM), eldst først, for én kategori. */
export function belopPerMaaned(entries: ReadonlyArray<MedDato>, kategori: Kategori, tilMaaned: string, antall: number): MaanedSum[] {
  let y = Number(tilMaaned.slice(0, 4));
  let m = Number(tilMaaned.slice(5, 7));
  const maaneder: string[] = [];
  for (let i = 0; i < antall; i++) {
    maaneder.unshift(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return maaneder.map((maaned) => {
    const deler = entries.filter((e) => e.kategori === kategori && harMaaned(e) && e.dato.startsWith(maaned));
    return { maaned, belop: sumBelop(deler), antall: deler.length };
  });
}

/** Sum og antall for én kategori fra og med `fraDato` (bare oppføringer med dag eller måned). */
export function belopSiden(entries: ReadonlyArray<MedDato>, kategori: Kategori, fraDato: string): { belop: number; antall: number } {
  const deler = entries.filter((e) => e.kategori === kategori && harMaaned(e) && e.dato >= fraDato);
  return { belop: sumBelop(deler), antall: deler.length };
}

/** Samme dato ett år tidligere (29. februar blir 28.). */
export function etAarTilbake(iso: string): string {
  const y = Number(iso.slice(0, 4)) - 1;
  const md = iso.slice(5);
  return `${y}-${md === "02-29" ? "02-28" : md}`;
}
