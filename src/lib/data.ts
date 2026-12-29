import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { attachment, entry, forsikringsavtale, odometerReading, reminder, valuation, vehicle, vehicleMember, type Entry, type Vehicle } from "@/db/schema";
import { finnBil, type Rolle } from "./tilgang";
import { kanSkrive } from "./roller";
import { avgiftITillegg, bilokonomi, kostnadIAar, type Bilokonomi } from "./calc";
import { forfallForBil, type PaaminnelseMedForfall } from "./reminders";
import { iDag } from "./dato";
import { kmPerAar, kmPerAarHele, type Avlesning, type KmEstimat } from "./calc/kmPerAar";
import { kostnadPerAar } from "./calc/perAar";

type Reminder = typeof reminder.$inferSelect;

export interface BilOversikt {
  bil: Vehicle;
  okonomi: Bilokonomi;
  forfall: PaaminnelseMedForfall<Reminder>[];
  kostnadIAar: number;
  /** Aktiv bil: siste 12 mnd hvis mulig. Solgt bil: snitt over eierperioden. */
  kmEstimat: KmEstimat | null;
  kmEstimatHele: KmEstimat | null;
  /** Avlesningene med km ved kjøp og salg, uten anslåtte tall */
  kmPunkter: Avlesning[];
}

function grupper<T extends { vehicleId: number }>(rader: T[]): Map<number, T[]> {
  const m = new Map<number, T[]>();
  for (const r of rader) {
    const l = m.get(r.vehicleId);
    if (l) l.push(r);
    else m.set(r.vehicleId, [r]);
  }
  return m;
}

function oversikt(
  bil: Vehicle,
  d: { entries: (typeof entry.$inferSelect)[]; avlesninger: { km: number; dato: string }[]; vurderinger: (typeof valuation.$inferSelect)[]; paaminnelser: Reminder[] },
  idag: string,
): BilOversikt {
  const okonomi = bilokonomi(bil, { entries: d.entries, avlesninger: d.avlesninger, verdivurderinger: d.vurderinger }, idag);
  const forfall = bil.salgsdato ? [] : forfallForBil(d.paaminnelser, { naaKm: okonomi.naaKm, euFrist: bil.euFrist, idag });
  // Kjøp (og salg) teller som avlesninger selv om de mangler i tabellen
  const avl = [
    // Anslåtte km ved kjøp/salg brukes ikke i estimatet
    ...(bil.kjopsdato && bil.startKm != null && !bil.startKmAnslag ? [{ dato: bil.kjopsdato, km: bil.startKm }] : []),
    ...d.avlesninger,
    ...(bil.salgsdato && bil.sluttKm != null && !bil.sluttKmAnslag ? [{ dato: bil.salgsdato, km: bil.sluttKm }] : []),
  ];
  const kmEstimatHele = kmPerAarHele(avl);
  return {
    bil,
    okonomi,
    forfall,
    kostnadIAar: kostnadIAar(d.entries, Number(idag.slice(0, 4))),
    kmEstimat: bil.salgsdato ? kmEstimatHele : kmPerAar(avl),
    kmEstimatHele,
    kmPunkter: avl,
  };
}

/** Id-er og roller for bilene brukeren har tilgang til. */
async function minebiler(userId: number) {
  return db
    .select({ vehicleId: vehicleMember.vehicleId, rolle: vehicleMember.rolle })
    .from(vehicleMember)
    .innerJoin(vehicle, eq(vehicle.id, vehicleMember.vehicleId))
    .where(and(eq(vehicleMember.userId, userId), isNull(vehicle.slettet)));
}

/** Brukerens bilpark med beregninger. Lite data per bruker, så vi henter alt i noen få spørringer. */
export async function hentBilpark(userId: number, idag = iDag()): Promise<(BilOversikt & { rolle: Rolle })[]> {
  const medlem = await minebiler(userId);
  if (medlem.length === 0) return [];
  const ider = medlem.map((m) => m.vehicleId);
  const roller = new Map(medlem.map((m) => [m.vehicleId, m.rolle]));
  const [biler, entries, avlesninger, vurderinger, paaminnelser] = await Promise.all([
    db.select().from(vehicle).where(inArray(vehicle.id, ider)).orderBy(desc(vehicle.kjopsdato), desc(vehicle.id)),
    db.select().from(entry).where(inArray(entry.vehicleId, ider)),
    db
      .select({ vehicleId: odometerReading.vehicleId, km: odometerReading.km, dato: odometerReading.dato })
      .from(odometerReading)
      .where(inArray(odometerReading.vehicleId, ider)),
    db.select().from(valuation).where(inArray(valuation.vehicleId, ider)),
    db.select().from(reminder).where(inArray(reminder.vehicleId, ider)),
  ]);
  const e = grupper(entries);
  const a = grupper(avlesninger);
  const v = grupper(vurderinger);
  const p = grupper(paaminnelser);
  return biler.map((bil) => ({
    ...oversikt(
      bil,
      { entries: e.get(bil.id) ?? [], avlesninger: a.get(bil.id) ?? [], vurderinger: v.get(bil.id) ?? [], paaminnelser: p.get(bil.id) ?? [] },
      idag,
    ),
    rolle: roller.get(bil.id)!,
  }));
}

/** Nåværende bil: den eksplisitt valgte aktive bilen, ellers uavsluttet bil med nyest kjøpsdato. */
export function naavaerende<T extends BilOversikt>(park: T[]): T | null {
  return park.find((b) => b.bil.erAktivBil && !b.bil.salgsdato) ?? park.find((b) => !b.bil.salgsdato) ?? null;
}

/** Én bil med alt innhold, eller null hvis den ikke finnes eller brukeren mangler tilgang. */
export async function hentBil(id: number, userId: number, idag = iDag()) {
  const t = await finnBil(userId, id, "les");
  if (!t) return null;
  const { bil, rolle } = t;
  const [entries, avlesninger, vurderinger, paaminnelser, vedlegg, avtaler] = await Promise.all([
    db.select().from(entry).where(eq(entry.vehicleId, id)).orderBy(desc(entry.dato), desc(entry.id)),
    db.select().from(odometerReading).where(eq(odometerReading.vehicleId, id)).orderBy(desc(odometerReading.dato), desc(odometerReading.km)),
    db.select().from(valuation).where(eq(valuation.vehicleId, id)).orderBy(desc(valuation.dato)),
    db.select().from(reminder).where(eq(reminder.vehicleId, id)).orderBy(asc(reminder.id)),
    db.select().from(attachment).where(eq(attachment.vehicleId, id)).orderBy(desc(attachment.opprettet)),
    db.select().from(forsikringsavtale).where(eq(forsikringsavtale.vehicleId, id)),
  ]);
  return {
    ...oversikt(bil, { entries, avlesninger, vurderinger, paaminnelser }, idag),
    rolle,
    entries,
    avlesninger,
    vurderinger,
    paaminnelser,
    vedlegg,
    avtaler,
  };
}

/** Verksteder og leverandører brukeren har brukt tidligere, til forslag i skjemaene. */
export async function tidligereVerksteder(userId: number): Promise<string[]> {
  const rader = await db
    .selectDistinct({ v: entry.verksted })
    .from(entry)
    .innerJoin(vehicleMember, and(eq(vehicleMember.vehicleId, entry.vehicleId), eq(vehicleMember.userId, userId)));
  const fraDok = await db
    .selectDistinct({ v: attachment.leverandor })
    .from(attachment)
    .innerJoin(vehicleMember, and(eq(vehicleMember.vehicleId, attachment.vehicleId), eq(vehicleMember.userId, userId)));
  // Samme navn med ulik store/små bokstaver vises én gang
  const unike = new Map([...rader, ...fraDok].flatMap((r) => (r.v ? [[r.v.toLocaleLowerCase("nb"), r.v] as const] : [])));
  return [...unike.values()].sort((a, b) => a.localeCompare(b, "nb"));
}

/** Alle biler brukeren har tilgang til, lett (uten økonomi), til sidemenyen. Aktive først, så nyeste kjøp først. */
export async function bilerTilMeny(userId: number) {
  const ider = (await minebiler(userId)).map((m) => m.vehicleId);
  if (ider.length === 0) return [];
  const biler = await db
    .select({
      id: vehicle.id,
      regnr: vehicle.regnr,
      merke: vehicle.merke,
      modell: vehicle.modell,
      aarsmodell: vehicle.aarsmodell,
      salgsdato: vehicle.salgsdato,
      kallenavn: vehicle.kallenavn,
      farge: vehicle.farge,
      erAktivBil: vehicle.erAktivBil,
    })
    .from(vehicle)
    .where(inArray(vehicle.id, ider))
    .orderBy(desc(vehicle.kjopsdato));
  // «aktiv» = ikke solgt/vraket (gruppering). `erAktivBil` er den ene bilen som merkes «Aktiv» og brukes som standard.
  return biler.map((b) => ({ ...b, aktiv: !b.salgsdato })).sort((a, b) => Number(b.erAktivBil) - Number(a.erAktivBil) || Number(b.aktiv) - Number(a.aktiv));
}
export type MenyBil = Awaited<ReturnType<typeof bilerTilMeny>>[number];

/** Alle oppføringer på brukerens biler, med bilene, til Kostnader-siden. Vedlegg telles per oppføring. */
export async function kostnaderForBruker(userId: number) {
  const ider = (await minebiler(userId)).map((m) => m.vehicleId);
  if (ider.length === 0) return { biler: [], entries: [] as Entry[], vedleggPerEntry: new Map<number, number>() };
  const [biler, entries, vedlegg] = await Promise.all([
    db
      .select({ id: vehicle.id, regnr: vehicle.regnr, merke: vehicle.merke, modell: vehicle.modell, kjopsdato: vehicle.kjopsdato, salgsdato: vehicle.salgsdato })
      .from(vehicle)
      .where(inArray(vehicle.id, ider))
      .orderBy(desc(vehicle.kjopsdato), desc(vehicle.id)),
    db.select().from(entry).where(inArray(entry.vehicleId, ider)).orderBy(desc(entry.dato), desc(entry.id)),
    db.select({ entryId: attachment.entryId }).from(attachment).where(inArray(attachment.vehicleId, ider)),
  ]);
  const vedleggPerEntry = new Map<number, number>();
  for (const v of vedlegg) if (v.entryId) vedleggPerEntry.set(v.entryId, (vedleggPerEntry.get(v.entryId) ?? 0) + 1);
  return { biler, entries, vedleggPerEntry };
}

/** Biler brukeren kan skrive til, til velgeren i oppføringsskjemaet, med siste km og aktive påminnelser. */
export async function bilvalg(userId: number) {
  const ider = (await minebiler(userId)).filter((m) => kanSkrive(m.rolle)).map((m) => m.vehicleId);
  if (ider.length === 0) return [];
  const [biler, km, paaminnelser] = await Promise.all([
    db
      .select({ id: vehicle.id, regnr: vehicle.regnr, merke: vehicle.merke, modell: vehicle.modell, salgsdato: vehicle.salgsdato, drivstofftype: vehicle.drivstofftype })
      .from(vehicle)
      .where(inArray(vehicle.id, ider))
      .orderBy(desc(vehicle.kjopsdato)),
    db.select({ vehicleId: odometerReading.vehicleId, km: odometerReading.km }).from(odometerReading).where(inArray(odometerReading.vehicleId, ider)),
    db
      .select({ id: reminder.id, vehicleId: reminder.vehicleId, type: reminder.type })
      .from(reminder)
      .where(and(eq(reminder.aktiv, true), inArray(reminder.vehicleId, ider))),
  ]);
  const maks = new Map<number, number>();
  for (const r of km) maks.set(r.vehicleId, Math.max(maks.get(r.vehicleId) ?? 0, r.km));
  return biler.map((b) => ({
    ...b,
    aktiv: !b.salgsdato,
    sisteKm: maks.get(b.id) ?? null,
    paaminnelser: paaminnelser.filter((p) => p.vehicleId === b.id).map(({ id, type }) => ({ id, type })),
  }));
}
export type Bilvalg = Awaited<ReturnType<typeof bilvalg>>[number];

/** Tidslinje over alle eierskap, med kostnad per år (drift + fordelt verditap + omregistreringsavgift). */
export async function hentTidslinje(userId: number, idag = iDag()) {
  const park = await hentBilpark(userId, idag);
  const ider = park.map((b) => b.bil.id);
  const oppforinger = ider.length
    ? await db
        .select({ vehicleId: entry.vehicleId, dato: entry.dato, datoPresisjon: entry.datoPresisjon, belop: entry.belop })
        .from(entry)
        .where(inArray(entry.vehicleId, ider))
    : [];
  const perAar = kostnadPerAar(
    park.map((b) => ({ id: b.bil.id, kjopsdato: b.bil.kjopsdato, salgsdato: b.bil.salgsdato, verditap: b.okonomi.verditap, avgift: avgiftITillegg(b.bil) })),
    oppforinger,
    idag,
  );
  return { park, perAar, idag };
}
