import "server-only";
/**
 * Forsikringsavtaler per bil. Brukes av både skjemaet i appen og MCP-verktøyene.
 * Regelen er at periodene aldri overlapper: en ny avtale avslutter den løpende dagen før den selv starter.
 */
import { and, eq, isNull, notExists } from "drizzle-orm";
import { db } from "@/db";
import { attachment, entry, forsikringsavtale, gjentakendePost, vehicle, type Forsikringsavtale } from "@/db/schema";
import { BETALINGSFREKVENSER, type Betalingsfrekvens } from "./kategorier";
import { gjeldendeAvtale, fornyelseFor, sorterAvtaler } from "./calc/avtaler";
import { nesteFornyelse } from "./calc/forsikring";
import { dato as visDato } from "./format";
import { iDag, leggTilDager, leggTilMnd } from "./dato";
import { genererGjentakende } from "./gjentakende-jobb";
import { MND_PER_PERIODE } from "./gjentakende";
import { avtaleKostnad, dekketTil, foersteUdekkede } from "./calc/avtalekostnad";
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

const POSTNAVN = { forsikring: "Forsikring", aarsavgift: "Trafikkforsikringsavgift" } as const;
type Avtalekategori = keyof typeof POSTNAVN;
const kanKostnadsfores = (a: Forsikringsavtale) => !!a.premie && !!a.betaling && !!fornyelseFor(a);

/** Første trekk som ikke allerede er dekket av en utgift brukeren har ført selv i samme kategori. */
async function startUtenDobbeltforing(tx: Tx, a: Forsikringsavtale, kategori: Avtalekategori, start: string) {
  const manuelle = await tx
    .select({ dato: entry.dato, datoPresisjon: entry.datoPresisjon })
    .from(entry)
    .where(and(eq(entry.vehicleId, a.vehicleId), eq(entry.kategori, kategori), isNull(entry.gjentakendePostId)));
  return foersteUdekkede(start, a.betaling!, dekketTil(manuelle, start, a.tilDato));
}

/**
 * Fører avtalen som fast kostnad: én post for forsikringen og én for trafikkforsikringsavgiften når den er oppgitt.
 * Kostnaden løper fra avtalens start. Trekk brukeren allerede har ført selv, hoppes over.
 *
 * Endres premien, gjelder det bare kommende trekk. Endres avgiften, fordeles også tidligere trekk på nytt, siden avgiften
 * da bare var ukjent. Oppføringer brukeren har endret beløpet på, røres ikke. `gammel` er avtalen slik den var før endringen.
 */
export async function settAvtaleSomFastKostnad(userId: number, vehicleId: number, avtaleId: number, idag: string = iDag(), gammel?: Pick<Forsikringsavtale, "tfaIPremien">) {
  await krevBil(userId, vehicleId, "skriv");
  const ny = await db.transaction(async (tx) => {
    const a = (await laasOgHent(tx, vehicleId)).find((x) => x.id === avtaleId);
    if (!a) throw new Valideringsfeil("Fant ikke forsikringsavtalen.");
    const fornyelse = fornyelseFor(a);
    if (!a.premie || !a.betaling || !fornyelse) throw new Valideringsfeil("For å legge premien inn som fast kostnad må premie, betalingsfrekvens og fornyelsesdato være fylt ut.");
    const { forsikring: nyForsikring, avgift: nyAvgift } = avtaleKostnad({ ...a, premie: a.premie, betaling: a.betaling });
    const poster = await tx.select().from(gjentakendePost).where(eq(gjentakendePost.forsikringsavtaleId, avtaleId));
    const forsikring = poster.find((p) => p.kategori === "forsikring");
    const avgift = poster.find((p) => p.kategori === "aarsavgift");

    let startDato: string;
    if (!forsikring?.genertTil) startDato = await startUtenDobbeltforing(tx, a, "forsikring", a.fraDato ?? nesteFornyelse(fornyelse, idag));
    else if (forsikring.frekvens === a.betaling) startDato = forsikring.startDato;
    else startDato = leggTilMnd(forsikring.genertTil, MND_PER_PERIODE[forsikring.frekvens]);
    const nyRytme = !forsikring?.genertTil || forsikring.frekvens !== a.betaling;

    const felles = (start: string) => ({ frekvens: a.betaling!, startDato: start, sluttDato: a.tilDato, aktiv: !a.tilDato || a.tilDato >= start });
    const lagre = async (kategori: Avtalekategori, fins: typeof forsikring, data: Partial<typeof gjentakendePost.$inferInsert> & ReturnType<typeof felles> & { belop: number }) => {
      const beskrivelse = a.selskap ? `${POSTNAVN[kategori]} ${a.selskap}` : POSTNAVN[kategori];
      if (fins) return (await tx.update(gjentakendePost).set({ ...data, beskrivelse }).where(eq(gjentakendePost.id, fins.id)).returning())[0]!;
      return (await tx.insert(gjentakendePost).values({ ...data, beskrivelse, vehicleId, kategori, erForsikring: true, forsikringsavtaleId: avtaleId }).returning())[0]!;
    };

    // Tidligere trekk med uendret beløp fordeles på nytt når avgiften er endret. Bare i samme rytme, ellers passer ikke beløpene.
    let fordelt: string[] = [];
    if (forsikring && !nyRytme) {
      const haddeIPremien = !!avgift && (gammel ?? a).tfaIPremien;
      const trukket = forsikring.belop + (haddeIPremien ? avgift.belop : 0);
      const riktig = trukket - (a.tfaIPremien ? nyAvgift : 0);
      if (riktig > 0) {
        const rader = await tx
          .update(entry)
          .set({ belop: riktig })
          .where(and(eq(entry.gjentakendePostId, forsikring.id), eq(entry.belop, forsikring.belop)))
          .returning({ periode: entry.gjentakendePeriode });
        fordelt = rader.map((r) => r.periode!).sort();
      }
    }
    await lagre("forsikring", forsikring, { belop: nyForsikring, ...felles(startDato), ...(nyRytme ? { genertTil: null } : {}) });

    if (nyAvgift > 0) {
      if (avgift && !nyRytme) await tx.update(entry).set({ belop: nyAvgift }).where(and(eq(entry.gjentakendePostId, avgift.id), eq(entry.belop, avgift.belop)));
      // Er avgiften del av premien, følger den forsikringstrekkene. Ellers kan brukeren ha ført den selv.
      const start = a.tfaIPremien ? startDato : await startUtenDobbeltforing(tx, a, "aarsavgift", startDato);
      const p = await lagre("aarsavgift", avgift, { belop: nyAvgift, ...felles(start), ...(nyRytme ? { genertTil: null } : { genertTil: forsikring!.genertTil }) });
      // En avgift i tillegg til premien gjelder også trekk der brukeren har endret forsikringsbeløpet
      const trekk = avgift || nyRytme || a.tfaIPremien
        ? fordelt
        : (await tx.select({ periode: entry.gjentakendePeriode }).from(entry).where(eq(entry.gjentakendePostId, forsikring!.id))).map((r) => r.periode!);
      const mangler = avgift ? [] : trekk.filter((periode) => periode >= start);
      if (mangler.length) {
        await tx
          .insert(entry)
          .values(mangler.map((periode) => ({ vehicleId, dato: periode, kategori: "aarsavgift" as const, belop: nyAvgift, notat: p.beskrivelse, kilde: "gjentakende", gjentakendePostId: p.id, gjentakendePeriode: periode })))
          .onConflictDoNothing();
      }
    } else if (avgift) {
      // Avgiften er fjernet fra avtalen: ta bort trekkene den laget, men ikke de som er endret eller har kvittering
      await tx.delete(entry).where(
        and(eq(entry.gjentakendePostId, avgift.id), eq(entry.belop, avgift.belop), notExists(tx.select({ id: attachment.id }).from(attachment).where(eq(attachment.entryId, entry.id)))),
      );
      await tx.delete(gjentakendePost).where(eq(gjentakendePost.id, avgift.id));
    }
    return !forsikring;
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

/** Setter avtalens faste kostnader på pause. */
export async function pauseFastKostnad(userId: number, vehicleId: number, avtaleId: number) {
  await krevBil(userId, vehicleId, "skriv");
  await db.update(gjentakendePost).set({ aktiv: false }).where(and(eq(gjentakendePost.forsikringsavtaleId, avtaleId), eq(gjentakendePost.vehicleId, vehicleId)));
}
