import "server-only";
/**
 * Forsikringsavtaler per bil. Brukes av både skjemaet i appen og MCP-verktøyene.
 * Regelen er at periodene aldri overlapper: en ny avtale avslutter den løpende dagen før den selv starter.
 */
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { entry, forsikringsavtale, gjentakendePost, vehicle, type Forsikringsavtale } from "@/db/schema";
import { BETALINGSFREKVENSER, type Betalingsfrekvens } from "./kategorier";
import { gjeldendeAvtale, fornyelseFor, sorterAvtaler } from "./calc/avtaler";
import { nesteFornyelse } from "./calc/forsikring";
import { dato as visDato } from "./format";
import { iDag, leggTilDager, leggTilMnd } from "./dato";
import { genererGjentakende } from "./gjentakende-jobb";
import { MND_PER_PERIODE } from "./gjentakende";
import { avgiftITillegg, avtaleTrekk, dekketTil, foersteUdekkede } from "./calc/avtalekostnad";
import { krevBil } from "./tilgang";
import { Valideringsfeil } from "./skjema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface AvtaleInput {
  selskap?: string | null;
  fraDato?: string | null;
  /** Siste dag avtalen gjelder. null = løpende */
  tilDato?: string | null;
  startKm?: number | null;
  sluttKm?: number | null;
  premie?: number | null; // øre per år
  kmGrense?: number | null;
  egenandel?: number | null; // øre
  fornyelse?: string | null;
  betaling?: Betalingsfrekvens | null;
  /** Trafikkforsikringsavgift i øre per `tfaFrekvens` */
  tfaBelop?: number | null;
  tfaFrekvens?: Betalingsfrekvens | null;
  /** Er avgiften en del av premien? Uten verdi: ja. */
  tfaIPremien?: boolean;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const navn = (a: Pick<Forsikringsavtale, "selskap">) => a.selskap ?? "avtalen uten selskap";

function sjekkFelt(a: AvtaleInput) {
  for (const [d, l] of [[a.fraDato, "Fra-dato"], [a.tilDato, "Til-dato"], [a.fornyelse, "Fornyelsesdato"]] as const) {
    if (d && (!ISO.test(d) || Number.isNaN(Date.parse(d)))) throw new Valideringsfeil(`${l} må være ÅÅÅÅ-MM-DD.`);
  }
  if (a.fraDato && a.tilDato && a.tilDato < a.fraDato) throw new Valideringsfeil("Til-dato kan ikke være før fra-dato.");
  for (const [v, l] of [[a.startKm, "Km ved start"], [a.sluttKm, "Km ved slutt"]] as const) {
    if (v != null && !(Number.isInteger(v) && v >= 0)) throw new Valideringsfeil(`${l} må være et helt tall, 0 eller høyere.`);
  }
  if (a.startKm != null && a.sluttKm != null && a.sluttKm < a.startKm) throw new Valideringsfeil("Km ved slutt kan ikke være lavere enn km ved start.");
  if (a.kmGrense != null && !(Number.isInteger(a.kmGrense) && a.kmGrense > 0)) throw new Valideringsfeil("Km-grensen må være et positivt heltall.");
  for (const [v, l] of [[a.premie, "Premie"], [a.egenandel, "Egenandel"], [a.tfaBelop, "Trafikkforsikringsavgift"]] as const) if (v != null && v < 0) throw new Valideringsfeil(`${l} kan ikke være negativ.`);
  for (const f of [a.betaling, a.tfaFrekvens]) {
    if (f != null && !(BETALINGSFREKVENSER as readonly string[]).includes(f)) throw new Valideringsfeil("Betalingsfrekvens må være månedlig, kvartalsvis eller årlig.");
  }
  if (a.tfaBelop) {
    if (!a.tfaFrekvens) throw new Valideringsfeil("Oppgi om trafikkforsikringsavgiften er per måned eller per år.");
    const perAar = a.tfaBelop * (12 / MND_PER_PERIODE[a.tfaFrekvens]);
    if (a.tfaIPremien !== false && a.premie && perAar >= a.premie) throw new Valideringsfeil("Trafikkforsikringsavgiften kan ikke være like høy som premien den er en del av. Sjekk beløpet og om det er per måned eller år.");
  }
}

/** Bare kjente felt som faktisk er sendt inn, med trimmet tekst. */
function felt(e: AvtaleInput): AvtaleInput {
  const { selskap, fraDato, tilDato, startKm, sluttKm, premie, kmGrense, egenandel, fornyelse, betaling, tfaBelop, tfaFrekvens, tfaIPremien } = e;
  const alle = { selskap: typeof selskap === "string" ? selskap.trim() || null : selskap, fraDato, tilDato, startKm, sluttKm, premie, kmGrense, egenandel, fornyelse, betaling, tfaBelop, tfaFrekvens, tfaIPremien };
  return Object.fromEntries(Object.entries(alle).filter(([, v]) => v !== undefined));
}

/** Avtalene på bilen, låst via bilraden så to samtidige lagringer ikke kan lage overlapp. */
async function laasOgHent(tx: Tx, vehicleId: number) {
  await tx.select({ id: vehicle.id }).from(vehicle).where(eq(vehicle.id, vehicleId)).for("update");
  return tx.select().from(forsikringsavtale).where(eq(forsikringsavtale.vehicleId, vehicleId));
}

/**
 * Den faste kostnaden følger avtalens slutt, og starten så lenge den ikke har begynt.
 * En post som ikke rekker å starte før avtalen er over, settes på pause.
 */
async function synkPost(tx: Tx, a: Forsikringsavtale, gammel: Forsikringsavtale) {
  if (a.tilDato === gammel.tilDato && a.fraDato === gammel.fraDato) return;
  const idag = iDag();
  const poster = await tx.select().from(gjentakendePost).where(eq(gjentakendePost.forsikringsavtaleId, a.id));
  for (const p of poster) {
    const startDato = a.fraDato && a.fraDato >= idag && p.startDato > idag && p.startDato === gammel.fraDato ? a.fraDato : p.startDato;
    const sluttDato = a.tilDato === gammel.tilDato ? p.sluttDato : a.tilDato;
    const varForSen = !!p.sluttDato && p.sluttDato < p.startDato;
    const aktiv = sluttDato && sluttDato < startDato ? false : varForSen ? true : p.aktiv;
    await tx.update(gjentakendePost).set({ startDato, sluttDato, aktiv }).where(eq(gjentakendePost.id, p.id));
  }
}

async function settTil(tx: Tx, a: Forsikringsavtale, tilDato: string | null) {
  const [r] = await tx.update(forsikringsavtale).set({ tilDato }).where(eq(forsikringsavtale.id, a.id)).returning();
  await synkPost(tx, r!, a);
}

function sjekkOverlapp(ny: Pick<Forsikringsavtale, "fraDato" | "tilDato">, andre: Forsikringsavtale[]) {
  for (const a of andre) {
    if ((ny.fraDato ?? "") <= (a.tilDato ?? "9999") && (a.fraDato ?? "") <= (ny.tilDato ?? "9999")) {
      throw new Valideringsfeil(`Perioden overlapper med ${navn(a)} (${a.fraDato ? visDato(a.fraDato) : "ukjent start"} til ${a.tilDato ? visDato(a.tilDato) : "løpende"}). Juster datoene.`);
    }
  }
}

/**
 * Oppretter en avtale. Løper en eldre avtale fortsatt, avsluttes den dagen før. Legges en tidligere avtale inn i etterkant
 * uten til-dato, slutter den dagen før neste avtale.
 */
export async function opprettAvtale(userId: number, vehicleId: number, e: AvtaleInput): Promise<Forsikringsavtale> {
  await krevBil(userId, vehicleId, "skriv");
  const ny = felt(e);
  sjekkFelt(ny);
  const fraDato = ny.fraDato;
  if (!fraDato) throw new Valideringsfeil("Fra-dato må fylles ut.");
  return db.transaction(async (tx) => {
    const alle = sorterAvtaler(await laasOgHent(tx, vehicleId));
    const forrige = alle.find((a) => (a.fraDato ?? "") < fraDato);
    const neste = alle.findLast((a) => (a.fraDato ?? "") > fraDato);
    const tilDato = ny.tilDato ?? (neste ? leggTilDager(neste.fraDato!, -1) : null);
    const lukkes = forrige && !forrige.tilDato ? forrige : null;
    sjekkOverlapp({ fraDato, tilDato }, alle.filter((a) => a !== lukkes));
    if (lukkes) await settTil(tx, lukkes, leggTilDager(fraDato, -1));
    const [r] = await tx.insert(forsikringsavtale).values({ ...ny, vehicleId, fraDato, tilDato }).returning();
    return r!;
  });
}

/** Endrer en avtale (felter som utelates beholdes). Flyttes starten, flyttes slutten på avtalen rett før tilsvarende. */
export async function endreAvtale(userId: number, vehicleId: number, avtaleId: number, e: AvtaleInput): Promise<Forsikringsavtale> {
  await krevBil(userId, vehicleId, "skriv");
  return db.transaction(async (tx) => {
    const alle = await laasOgHent(tx, vehicleId);
    const gammel = alle.find((a) => a.id === avtaleId);
    if (!gammel) throw new Valideringsfeil("Fant ikke forsikringsavtalen.");
    const ny = { ...gammel, ...felt(e) };
    sjekkFelt(ny);
    if (gammel.fraDato && !ny.fraDato) throw new Valideringsfeil("Fra-dato må fylles ut.");
    const andre = alle.filter((a) => a.id !== avtaleId);
    const forrige = gammel.fraDato ? andre.find((a) => a.tilDato === leggTilDager(gammel.fraDato!, -1)) : undefined;
    if (forrige && ny.fraDato && ny.fraDato !== gammel.fraDato) {
      const slutt = leggTilDager(ny.fraDato, -1);
      if (forrige.fraDato && slutt < forrige.fraDato) throw new Valideringsfeil(`Fra-dato må være etter at ${navn(forrige)} startet (${visDato(forrige.fraDato)}).`);
      await settTil(tx, forrige, slutt);
      forrige.tilDato = slutt;
    }
    sjekkOverlapp(ny, andre);
    const [r] = await tx.update(forsikringsavtale).set(felt(ny)).where(eq(forsikringsavtale.id, avtaleId)).returning();
    await synkPost(tx, r!, gammel);
    return r!;
  });
}

/** Endrer avtalen som gjelder i dag, eller oppretter den første når bilen ikke har noen. */
export async function endreGjeldendeAvtale(userId: number, vehicleId: number, e: AvtaleInput, idag: string = iDag()) {
  await krevBil(userId, vehicleId, "skriv");
  const alle = await db.select().from(forsikringsavtale).where(eq(forsikringsavtale.vehicleId, vehicleId));
  const naa = gjeldendeAvtale(alle, idag);
  if (naa) return lagreAvtaleMedKostnad(userId, vehicleId, naa.id, e);
  return lagreAvtaleMedKostnad(userId, vehicleId, null, { fraDato: idag, ...felt(e) });
}

/**
 * Sletter en avtale og den faste kostnaden den styrer; oppføringer som allerede er laget beholdes.
 * Slettes den nyeste, løpende avtalen, løper avtalen rett før videre.
 */
export async function slettAvtale(userId: number, vehicleId: number, avtaleId: number): Promise<void> {
  await krevBil(userId, vehicleId, "skriv");
  await db.transaction(async (tx) => {
    const alle = await laasOgHent(tx, vehicleId);
    const a = alle.find((x) => x.id === avtaleId);
    if (!a) throw new Valideringsfeil("Fant ikke forsikringsavtalen.");
    await tx.delete(gjentakendePost).where(eq(gjentakendePost.forsikringsavtaleId, avtaleId));
    await tx.delete(forsikringsavtale).where(eq(forsikringsavtale.id, avtaleId));
    const forrige = a.fraDato ? alle.find((x) => x.tilDato === leggTilDager(a.fraDato!, -1)) : undefined;
    if (forrige && !a.tilDato) await settTil(tx, forrige, null);
  });
}

const kanKostnadsfores = (a: Forsikringsavtale) => !!a.premie && !!a.betaling && !!fornyelseFor(a);

/** Første trekk som ikke allerede er dekket av en forsikring brukeren har ført selv. */
async function startUtenDobbeltforing(tx: Tx, a: Forsikringsavtale, start: string) {
  const manuelle = await tx
    .select({ dato: entry.dato, datoPresisjon: entry.datoPresisjon })
    .from(entry)
    .where(and(eq(entry.vehicleId, a.vehicleId), eq(entry.kategori, "forsikring"), isNull(entry.gjentakendePostId)));
  return foersteUdekkede(start, a.betaling!, dekketTil(manuelle, start, a.tilDato));
}

/**
 * Fører avtalen som én fast kostnad: premien og trafikkforsikringsavgiften samlet, slik de betales.
 * Kostnaden løper fra avtalens start. Trekk brukeren allerede har ført selv, hoppes over.
 *
 * Endres premien, gjelder det bare kommende trekk. Endres bare avgiften, rettes også tidligere trekk, siden avgiften da
 * bare var ukjent. Oppføringer brukeren har endret beløpet på, røres ikke. `gammel` er avtalen slik den var før endringen.
 */
export async function settAvtaleSomFastKostnad(userId: number, vehicleId: number, avtaleId: number, idag: string = iDag(), gammel?: Forsikringsavtale) {
  await krevBil(userId, vehicleId, "skriv");
  const ny = await db.transaction(async (tx) => {
    const a = (await laasOgHent(tx, vehicleId)).find((x) => x.id === avtaleId);
    if (!a) throw new Valideringsfeil("Fant ikke forsikringsavtalen.");
    const fornyelse = fornyelseFor(a);
    if (!a.premie || !a.betaling || !fornyelse) throw new Valideringsfeil("For å legge premien inn som fast kostnad må premie, betalingsfrekvens og fornyelsesdato være fylt ut.");
    const betaling = a.betaling;
    const [post] = await tx.select().from(gjentakendePost).where(eq(gjentakendePost.forsikringsavtaleId, avtaleId));

    let startDato: string;
    if (!post?.genertTil) startDato = await startUtenDobbeltforing(tx, a, a.fraDato ?? nesteFornyelse(fornyelse, idag));
    else if (post.frekvens === betaling) startDato = post.startDato;
    else startDato = leggTilMnd(post.genertTil, MND_PER_PERIODE[post.frekvens]);
    const nyRytme = post?.frekvens !== betaling;

    const endring = gammel && gammel.premie === a.premie ? avgiftITillegg({ ...a, betaling }) - avgiftITillegg({ ...gammel, betaling }) : 0;
    if (post && !nyRytme && endring !== 0) {
      await tx.update(entry).set({ belop: post.belop + endring }).where(and(eq(entry.gjentakendePostId, post.id), eq(entry.belop, post.belop)));
    }

    const data = {
      beskrivelse: a.selskap ? `Forsikring ${a.selskap}` : "Forsikring",
      belop: avtaleTrekk({ ...a, premie: a.premie, betaling }),
      frekvens: betaling,
      startDato,
      sluttDato: a.tilDato,
      aktiv: !a.tilDato || a.tilDato >= startDato,
      ...(nyRytme ? { genertTil: null } : {}),
    };
    if (post) await tx.update(gjentakendePost).set(data).where(eq(gjentakendePost.id, post.id));
    else await tx.insert(gjentakendePost).values({ ...data, vehicleId, kategori: "forsikring", erForsikring: true, forsikringsavtaleId: avtaleId });
    return !post;
  });
  await genererGjentakende(idag);
  return { ny };
}

/**
 * Lagrer avtalen og kostnaden i ett. `fastKostnad` true/false er brukerens valg. Uten valg (MCP) føres avtalen som kostnad
 * når premie og betaling er kjent, med mindre brukeren har satt kostnaden på pause.
 */
export async function lagreAvtaleMedKostnad(userId: number, vehicleId: number, avtaleId: number | null, e: AvtaleInput, fastKostnad?: boolean): Promise<Forsikringsavtale> {
  await krevBil(userId, vehicleId, "skriv");
  const gammel = avtaleId ? (await db.select().from(forsikringsavtale).where(and(eq(forsikringsavtale.id, avtaleId), eq(forsikringsavtale.vehicleId, vehicleId))))[0] : undefined;
  const a = avtaleId ? await endreAvtale(userId, vehicleId, avtaleId, e) : await opprettAvtale(userId, vehicleId, e);
  let paa = fastKostnad;
  if (paa === undefined) {
    const poster = await db.select().from(gjentakendePost).where(eq(gjentakendePost.forsikringsavtaleId, a.id));
    paa = kanKostnadsfores(a) && (poster.length === 0 || poster.some((p) => p.aktiv || (!!p.sluttDato && p.sluttDato < p.startDato)));
    if (!paa) return a;
  }
  if (paa) await settAvtaleSomFastKostnad(userId, vehicleId, a.id, iDag(), gammel);
  else await pauseFastKostnad(userId, vehicleId, a.id);
  return a;
}

/** Setter avtalens faste kostnad på pause. */
export async function pauseFastKostnad(userId: number, vehicleId: number, avtaleId: number) {
  await krevBil(userId, vehicleId, "skriv");
  await db.update(gjentakendePost).set({ aktiv: false }).where(and(eq(gjentakendePost.forsikringsavtaleId, avtaleId), eq(gjentakendePost.vehicleId, vehicleId)));
}
