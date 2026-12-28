import "server-only";
/** Data til Garasjen: handlingsliste, budsjett, faste kostnader og nøkkeltall. */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { budsjett, entry, forsikringsavtale, gjentakendePost, importLogg, odometerReading, valuation } from "@/db/schema";
import { hentBilpark, naavaerende } from "./data";
import { iDag, leggTilDager } from "./dato";
import { byggHandlingsliste, type Punkt } from "./handlingsliste";
import { KATEGORI_GRUPPE } from "./kategorier";
import { budsjettBruk } from "./budsjett";
import { avtalerMedKm, fornyelseFor } from "./calc/avtaler";
import { perioderIVindu } from "./gjentakende";
import { driftMotFjor, ladingIAar, snittPerMaaned12 } from "./calc/nokkeltall";
import type { AppUser } from "@/db/schema";

export interface FastKostnad {
  postId: number;
  vehicleId: number;
  beskrivelse: string;
  kategori: string;
  dato: string;
  belop: number;
}

export async function hentForside(bruker: Pick<AppUser, "id" | "fristDager">, idag = iDag()) {
  const park = await hentBilpark(bruker.id, idag);
  const aktive = park.filter((b) => !b.bil.salgsdato);
  const ider = aktive.map((b) => b.bil.id);
  const aar = Number(idag.slice(0, 4));
  if (ider.length === 0) return { park, naa: null, punkter: [] as Punkt[], faste: [] as FastKostnad[], budsjettKort: null, nokkeltall: null };

  const [avlesninger, vurderinger, budsjetter, poster, importer, entries, avtaler] = await Promise.all([
    db.select({ vehicleId: odometerReading.vehicleId, km: odometerReading.km, dato: odometerReading.dato }).from(odometerReading).where(inArray(odometerReading.vehicleId, ider)),
    db.select({ vehicleId: valuation.vehicleId, dato: valuation.dato }).from(valuation).where(inArray(valuation.vehicleId, ider)),
    db.select().from(budsjett).where(inArray(budsjett.vehicleId, ider)),
    db.select().from(gjentakendePost).where(and(inArray(gjentakendePost.vehicleId, ider), eq(gjentakendePost.aktiv, true))),
    db.select().from(importLogg).where(and(inArray(importLogg.vehicleId, ider), eq(importLogg.kilde, "skyttelpass"))),
    db.select().from(entry).where(inArray(entry.vehicleId, ider)),
    db.select().from(forsikringsavtale).where(inArray(forsikringsavtale.vehicleId, ider)),
  ]);

  const punkter = aktive.flatMap((b) => {
    const id = b.bil.id;
    const forsikring = avtalerMedKm(avtaler.filter((a) => a.vehicleId === id), avlesninger.filter((a) => a.vehicleId === id), idag).find((a) => a.status === "gjeldende");
    const avtale = forsikring?.avtale;
    const mine = entries.filter((e) => e.vehicleId === id && e.dato.startsWith(`${aar}-`) && e.dato <= idag);
    const brukt = {
      samlet: mine.reduce((a, e) => a + e.belop, 0),
      hendelse: mine.filter((e) => KATEGORI_GRUPPE[e.kategori] === "hendelse").reduce((a, e) => a + e.belop, 0),
      lopende: mine.filter((e) => KATEGORI_GRUPPE[e.kategori] === "lopende").reduce((a, e) => a + e.belop, 0),
    };
    const imp = importer.filter((i) => i.vehicleId === id).map((i) => i.dekkerTil).sort().at(-1) ?? null;
    // Uten importlogg brukes siste bompengeoppføring med eksakt dato som tegn på hvor langt dataene dekker
    const sisteBom = entries.filter((e) => e.vehicleId === id && e.kategori === "bompenger" && e.datoPresisjon === "dag").map((e) => e.dato).sort().at(-1) ?? null;
    return byggHandlingsliste(
      {
        vehicleId: id,
        avlesninger: avlesninger.filter((a) => a.vehicleId === id),
        forsikringKmGrense: avtale?.kmGrense ?? null,
        forsikringStartKm: forsikring?.start?.km ?? null,
        forsikringFornyelse: avtale ? fornyelseFor(avtale) : null,
        forsikringFra: avtale?.fraDato ?? null,
        forsikringTil: avtale?.tilDato ?? null,
        budsjetter: budsjetter.filter((x) => x.vehicleId === id).map((x) => ({ aar: x.aar, type: x.type, belop: x.belop })),
        brukt,
        sisteVurdering: vurderinger.filter((v) => v.vehicleId === id).map((v) => v.dato).sort().at(-1) ?? null,
        importDekkerTil: imp ?? sisteBom,
        forfall: b.forfall,
      },
      { idag, fristDager: bruker.fristDager },
    ).map((p) => (aktive.length > 1 ? { ...p, tittel: `${p.tittel} · ${b.bil.kallenavn ?? b.bil.modell}` } : p));
  });
  const rang = { na: 0, bor: 1, info: 2 } as const;
  punkter.sort((a, b) => rang[a.alvor] - rang[b.alvor]);

  const naa = naavaerende(park);
  const slutt = leggTilDager(idag, 90);
  const faste: FastKostnad[] = poster
    .flatMap((p) => perioderIVindu(p, idag, slutt).map((dato) => ({ postId: p.id, vehicleId: p.vehicleId, beskrivelse: p.beskrivelse ?? p.kategori, kategori: p.kategori, dato, belop: p.belop })))
    .sort((a, b) => (a.dato < b.dato ? -1 : 1));

  let budsjettKort: { aar: number; brukt: number; budsjett: number; andel: number; nivaa: "ok" | "naer" | "over"; vehicleId: number } | null = null;
  let nokkeltall = null;
  if (naa) {
    const id = naa.bil.id;
    const b = budsjetter.find((x) => x.vehicleId === id && x.aar === aar && x.type === null);
    const rader = entries.filter((e) => e.vehicleId === id);
    const bruk = b ? budsjettBruk(rader.filter((e) => e.dato.startsWith(`${aar}-`) && e.dato <= idag).reduce((a, e) => a + e.belop, 0), b.belop) : null;
    if (bruk) budsjettKort = { aar, vehicleId: id, ...bruk };
    nokkeltall = {
      vehicleId: id,
      drift: driftMotFjor(rader, idag),
      orePerKmDrift: naa.okonomi.orePerKmDrift,
      bomSnitt: snittPerMaaned12(rader, "bompenger", idag),
      lading: ladingIAar(rader, String(aar)),
    };
  }
  return { park, naa, punkter, faste, budsjettKort, nokkeltall };
}
