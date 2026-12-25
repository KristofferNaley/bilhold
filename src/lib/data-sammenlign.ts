import "server-only";
import { and, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { entry } from "@/db/schema";
import { hentTidslinje } from "./data";
import { kandidater } from "./okonomi-tjenester";
import { bilKolonne, kandidatKolonne, type FaktiskBruk, type Kolonne } from "./calc/sammenlign";
import { ladingIAar } from "./calc/nokkeltall";
import { leggTilDager } from "./dato";

/** Alt «Sammenlign biler» trenger: kolonner for biler og kandidater, plus kostnad per år til diagrammet. */
export async function hentSammenligning(userId: number) {
  const { park, perAar, idag } = await hentTidslinje(userId);
  const biler = park.map(
    (b): Kolonne => ({
      ...bilKolonne({ id: b.bil.id, navn: b.bil.kallenavn ?? `${b.bil.merke} ${b.bil.modell}`, kjopspris: b.bil.kjopspris, kjopsdato: b.bil.kjopsdato, okonomi: b.okonomi, kmEstimat: b.kmEstimat }),
    }),
  );
  // Faktisk bruk fra bilen du kjører nå: km/år, bom og parkering siste 12 mnd og eget kr/kWh
  const aktiv = park.find((b) => b.bil.erAktivBil && b.okonomi.aktiv) ?? park.find((b) => b.okonomi.aktiv) ?? null;
  const fra = leggTilDager(idag, -365);
  const rader = aktiv ? await db.select().from(entry).where(and(eq(entry.vehicleId, aktiv.bil.id), gte(entry.dato, fra))) : [];
  const sum = (k: string) => rader.filter((r) => r.kategori === k && r.datoPresisjon === "dag").reduce((a, r) => a + r.belop, 0);
  const alleLading = aktiv ? await db.select().from(entry).where(and(inArray(entry.kategori, ["lading"]), eq(entry.vehicleId, aktiv.bil.id))) : [];
  const egen = ladingIAar(alleLading, idag.slice(0, 4)).orePerKwh ?? ladingIAar(alleLading, String(Number(idag.slice(0, 4)) - 1)).orePerKwh;
  const bruk: FaktiskBruk = { kmPerAar: aktiv?.kmEstimat?.kmPerAar ?? null, bomPerAar: sum("bompenger"), parkeringPerAar: sum("parkering"), egenOrePerKwh: egen };
  const kand = await kandidater(userId);
  const kandidatKolonner = kand.map((k) => kandidatKolonne(k, bruk));
  return { biler, kandidater: kand, kandidatKolonner, bruk, aktivNavn: aktiv ? `${aktiv.bil.merke} ${aktiv.bil.modell}` : null, perAar, park, idag };
}
