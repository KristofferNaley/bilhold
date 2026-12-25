import "server-only";
/**
 * Tjenester for budsjett, gjentakende poster, lading, kandidater og importlogg.
 * Brukes av både skjemaene i appen og MCP-verktøyene, så reglene finnes ett sted.
 */
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { budsjett, entry, gjentakendePost, importLogg, kandidat, type Entry, type Kategori } from "@/db/schema";
import { BETALINGSFREKVENSER, KATEGORI_GRUPPE, LADESTEDER, type Betalingsfrekvens, type Ladested } from "./kategorier";
import { krevBil } from "./tilgang";
import { Valideringsfeil } from "./skjema";
import { registrerOppforing } from "./tjenester";
import { genererGjentakende } from "./gjentakende-jobb";
import { iDag } from "./dato";
import { nesteFornyelse } from "./calc/forsikring";
import { MND_PER_PERIODE } from "./gjentakende";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dato = (d: string, l: string) => {
  if (!ISO.test(d) || Number.isNaN(Date.parse(d))) throw new Valideringsfeil(`${l} må være ÅÅÅÅ-MM-DD.`);
  return d;
};

// --- Budsjett ---

export type BudsjettType = "hendelse" | "lopende" | null;

/** Setter budsjett for bil og år (samlet, eller per kostnadstype). `belop` null fjerner det. Beløp i øre. */
export async function settBudsjett(userId: number, vehicleId: number, aar: number, type: BudsjettType, belop: number | null) {
  await krevBil(userId, vehicleId, "skriv");
  if (!Number.isInteger(aar) || aar < 2000 || aar > 2100) throw new Valideringsfeil("Ugyldig år.");
  const treff = and(eq(budsjett.vehicleId, vehicleId), eq(budsjett.aar, aar), type ? eq(budsjett.type, type) : isNull(budsjett.type));
  if (belop == null) {
    await db.delete(budsjett).where(treff);
    return null;
  }
  if (belop < 0) throw new Valideringsfeil("Budsjettet kan ikke være negativt.");
  const [fins] = await db.select().from(budsjett).where(treff);
  if (fins) {
    const [r] = await db.update(budsjett).set({ belop }).where(eq(budsjett.id, fins.id)).returning();
    return r!;
  }
  const [r] = await db.insert(budsjett).values({ vehicleId, aar, type, belop }).returning();
  return r!;
}

export async function hentBudsjetter(userId: number, vehicleId: number) {
  await krevBil(userId, vehicleId, "les");
  return db.select().from(budsjett).where(eq(budsjett.vehicleId, vehicleId)).orderBy(desc(budsjett.aar));
}

// --- Gjentakende poster ---

export interface NyPost {
  vehicleId: number;
  kategori: Kategori;
  beskrivelse?: string | null;
  belop: number; // øre per periode
  frekvens: Betalingsfrekvens;
  startDato: string;
  sluttDato?: string | null;
  aktiv?: boolean;
}

function sjekkPost(p: Omit<NyPost, "vehicleId">) {
  if (KATEGORI_GRUPPE[p.kategori] !== "lopende") throw new Valideringsfeil("Gjentakende poster må ha en løpende kategori (f.eks. forsikring, bompenger, parkering, lading).");
  if (!(BETALINGSFREKVENSER as readonly string[]).includes(p.frekvens)) throw new Valideringsfeil("Frekvens må være månedlig, kvartalsvis eller årlig.");
  if (!(p.belop > 0)) throw new Valideringsfeil("Beløp må være større enn 0.");
  dato(p.startDato, "Startdato");
  if (p.sluttDato) {
    dato(p.sluttDato, "Sluttdato");
    if (p.sluttDato < p.startDato) throw new Valideringsfeil("Sluttdato kan ikke være før startdato.");
  }
}

/** Oppretter en gjentakende post og genererer straks oppføringer for perioder som allerede har startet. */
export async function opprettPost(userId: number, p: NyPost) {
  await krevBil(userId, p.vehicleId, "skriv");
  sjekkPost(p);
  const [r] = await db
    .insert(gjentakendePost)
    .values({ vehicleId: p.vehicleId, kategori: p.kategori, beskrivelse: p.beskrivelse?.trim() || null, belop: p.belop, frekvens: p.frekvens, startDato: p.startDato, sluttDato: p.sluttDato || null, aktiv: p.aktiv ?? true })
    .returning();
  const gen = await genererGjentakende(iDag());
  return { post: r!, opprettetOppforinger: gen.opprettet };
}

async function krevPost(userId: number, id: number, nivaa: "les" | "skriv") {
  const [p] = await db.select().from(gjentakendePost).where(eq(gjentakendePost.id, id));
  if (!p) throw new Valideringsfeil("Fant ikke den gjentakende posten.");
  await krevBil(userId, p.vehicleId, nivaa).catch(() => {
    throw new Valideringsfeil("Fant ikke den gjentakende posten.");
  });
  return p;
}

/**
 * Endrer en post. Allerede genererte oppføringer endres IKKE (de er historikk); endringen gjelder perioder
 * som ennå ikke er generert. Endres startdatoen bakover, genereres de nye periodene.
 */
export async function endrePost(userId: number, id: number, e: Partial<Omit<NyPost, "vehicleId">>) {
  const gammel = await krevPost(userId, id, "skriv");
  const ny = { ...gammel, ...e, beskrivelse: e.beskrivelse === undefined ? gammel.beskrivelse : e.beskrivelse?.trim() || null };
  sjekkPost({ kategori: ny.kategori, belop: ny.belop, frekvens: ny.frekvens, startDato: ny.startDato, sluttDato: ny.sluttDato });
  const [r] = await db
    .update(gjentakendePost)
    .set({
      kategori: ny.kategori,
      beskrivelse: ny.beskrivelse,
      belop: ny.belop,
      frekvens: ny.frekvens,
      startDato: ny.startDato,
      sluttDato: ny.sluttDato || null,
      aktiv: ny.aktiv,
      // Flyttes starten bakover, skal de nye periodene genereres (unik indeks hindrer duplikater)
      ...(ny.startDato < gammel.startDato || ny.frekvens !== gammel.frekvens ? { genertTil: null } : {}),
    })
    .where(eq(gjentakendePost.id, id))
    .returning();
  const gen = await genererGjentakende(iDag());
  return { post: r!, opprettetOppforinger: gen.opprettet };
}

/** Sletter selve posten. Oppføringene den har laget beholdes (koblingen fjernes). */
export async function slettPost(userId: number, id: number) {
  await krevPost(userId, id, "skriv");
  const antall = (await db.select({ id: entry.id }).from(entry).where(eq(entry.gjentakendePostId, id))).length;
  await db.delete(gjentakendePost).where(eq(gjentakendePost.id, id));
  return { beholdteOppforinger: antall };
}

export async function poster(userId: number, vehicleId: number) {
  await krevBil(userId, vehicleId, "les");
  return db.select().from(gjentakendePost).where(eq(gjentakendePost.vehicleId, vehicleId)).orderBy(desc(gjentakendePost.aktiv), asc(gjentakendePost.startDato));
}

// --- Lading ---

export interface NyLading {
  userId: number;
  vehicleId: number;
  dato: string;
  kwh: number;
  /** Totalbeløp i øre. Utelates det, regnes det ut fra orePerKwh. */
  belop?: number | null;
  /** Øre per kWh. Utelates det, regnes det ut fra belop. */
  orePerKwh?: number | null;
  sted: Ladested;
  km?: number | null;
  notat?: string | null;
}

/** Regner ut manglende av beløp og pris per kWh. */
export function ladingBelop(kwh: number, belop?: number | null, orePerKwh?: number | null): { belop: number; orePerKwh: number } {
  if (!(kwh > 0)) throw new Valideringsfeil("kWh må være større enn 0.");
  if (belop != null && belop >= 0) return { belop, orePerKwh: Math.round((belop / kwh) * 100) / 100 };
  if (orePerKwh != null && orePerKwh >= 0) return { belop: Math.round(kwh * orePerKwh), orePerKwh };
  throw new Valideringsfeil("Oppgi enten totalbeløp eller kr/kWh.");
}

export async function registrerLading(l: NyLading): Promise<Entry> {
  if (!(LADESTEDER as readonly string[]).includes(l.sted)) throw new Valideringsfeil("Sted må være hjemme, jobb eller offentlig.");
  const { belop, orePerKwh } = ladingBelop(l.kwh, l.belop, l.orePerKwh);
  const { entry: e } = await registrerOppforing({
    userId: l.userId,
    vehicleId: l.vehicleId,
    dato: l.dato,
    kategori: "lading",
    belop,
    km: l.km ?? null,
    verksted: null,
    notat: l.notat ?? null,
    lading: { kwh: l.kwh, orePerKwh, sted: l.sted },
  });
  return e;
}

// --- Kandidater ---

export interface KandidatInput {
  navn: string;
  pris: number; // øre
  forsikringPerAar?: number | null;
  verditapPerAar?: number | null;
  forbruk?: number | null;
  forbrukEnhet?: "kwh_per_100km" | "l_per_mil" | null;
  /** Øre per kWh eller per liter */
  energipris?: number | null;
  notat?: string | null;
}

function sjekkKandidat(k: KandidatInput) {
  if (!k.navn?.trim()) throw new Valideringsfeil("Kandidaten trenger et navn.");
  if (!(k.pris >= 0)) throw new Valideringsfeil("Pris må være 0 eller mer.");
  if (k.forbruk != null && !k.forbrukEnhet) throw new Valideringsfeil("Oppgi enhet for forbruk (kWh/100 km eller l/mil).");
  for (const [v, l] of [[k.forsikringPerAar, "Forsikring"], [k.verditapPerAar, "Verditap"], [k.forbruk, "Forbruk"], [k.energipris, "Energipris"]] as const) {
    if (v != null && v < 0) throw new Valideringsfeil(`${l} kan ikke være negativ.`);
  }
}

export async function opprettKandidat(userId: number, k: KandidatInput) {
  sjekkKandidat(k);
  const [r] = await db
    .insert(kandidat)
    .values({ userId, navn: k.navn.trim(), pris: k.pris, forsikringPerAar: k.forsikringPerAar ?? null, verditapPerAar: k.verditapPerAar ?? null, forbruk: k.forbruk ?? null, forbrukEnhet: k.forbrukEnhet ?? null, energipris: k.energipris ?? null, notat: k.notat?.trim() || null })
    .returning();
  return r!;
}

export async function endreKandidat(userId: number, id: number, k: Partial<KandidatInput>) {
  const [g] = await db.select().from(kandidat).where(and(eq(kandidat.id, id), eq(kandidat.userId, userId)));
  if (!g) throw new Valideringsfeil("Fant ikke kandidaten.");
  const ny: KandidatInput = { navn: g.navn, pris: g.pris, forsikringPerAar: g.forsikringPerAar, verditapPerAar: g.verditapPerAar, forbruk: g.forbruk, forbrukEnhet: g.forbrukEnhet, energipris: g.energipris, notat: g.notat, ...k };
  sjekkKandidat(ny);
  const [r] = await db.update(kandidat).set({ ...ny, navn: ny.navn.trim() }).where(eq(kandidat.id, id)).returning();
  return r!;
}

export async function slettKandidat(userId: number, id: number) {
  const r = await db.delete(kandidat).where(and(eq(kandidat.id, id), eq(kandidat.userId, userId))).returning({ id: kandidat.id });
  if (r.length === 0) throw new Valideringsfeil("Fant ikke kandidaten.");
}

export const kandidater = (userId: number) => db.select().from(kandidat).where(eq(kandidat.userId, userId)).orderBy(asc(kandidat.navn));

// --- Importlogg ---

export async function loggImport(userId: number, vehicleId: number, i: { kilde: string; dekkerFra: string; dekkerTil: string; antall?: number }) {
  await krevBil(userId, vehicleId, "skriv");
  dato(i.dekkerFra, "Fra-dato");
  dato(i.dekkerTil, "Til-dato");
  if (i.dekkerTil < i.dekkerFra) throw new Valideringsfeil("Til-dato kan ikke være før fra-dato.");
  const [r] = await db.insert(importLogg).values({ vehicleId, kilde: i.kilde.trim().toLowerCase() || "skyttelpass", dekkerFra: i.dekkerFra, dekkerTil: i.dekkerTil, antall: i.antall ?? 0 }).returning();
  return r!;
}

// --- Forsikring som fast kostnad ---

/**
 * Oppretter (eller oppdaterer) den gjentakende posten for bilens forsikring ut fra premie, betalingsfrekvens og
 * fornyelsesdato på bilen. Første periode er neste fornyelse; tidligere perioder lages ikke (ingen historikk skrives).
 * Allerede genererte oppføringer endres aldri.
 */
export async function settForsikringSomFastKostnad(userId: number, vehicleId: number, idag: string = iDag()) {
  const { bil } = await krevBil(userId, vehicleId, "skriv");
  if (!bil.forsikringspremie || bil.forsikringspremie <= 0) throw new Valideringsfeil("Fyll ut premie per år først.");
  if (!bil.forsikringBetaling) throw new Valideringsfeil("Velg betalingsfrekvens først.");
  if (!bil.forsikringFornyelse) throw new Valideringsfeil("Fyll ut fornyelsesdato først.");
  const belop = Math.round(bil.forsikringspremie / (12 / MND_PER_PERIODE[bil.forsikringBetaling]));
  const startDato = nesteFornyelse(bil.forsikringFornyelse, idag);
  const [fins] = await db.select().from(gjentakendePost).where(and(eq(gjentakendePost.vehicleId, vehicleId), eq(gjentakendePost.erForsikring, true)));
  if (fins) {
    const [r] = await db
      .update(gjentakendePost)
      .set({ belop, frekvens: bil.forsikringBetaling, startDato, aktiv: true, ...(startDato < fins.startDato || bil.forsikringBetaling !== fins.frekvens ? { genertTil: null } : {}) })
      .where(eq(gjentakendePost.id, fins.id))
      .returning();
    return { post: r!, ny: false };
  }
  const [r] = await db
    .insert(gjentakendePost)
    .values({ vehicleId, kategori: "forsikring", beskrivelse: bil.forsikringsselskap ? `Forsikring ${bil.forsikringsselskap}` : "Forsikring", belop, frekvens: bil.forsikringBetaling, startDato, erForsikring: true })
    .returning();
  await genererGjentakende(idag);
  return { post: r!, ny: true };
}
