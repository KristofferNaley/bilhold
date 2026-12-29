import "server-only";
import { readFile } from "node:fs/promises";
import { and, eq, gt, inArray, isNull, lt, ne, or } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/db";
import { medBilavlesninger, sikreAvlesninger } from "./calc/bilavlesninger";
import { appUser, attachment, entry, odometerReading, opplastingslenke, vehicle, vehicleMember, type Attachment, type Dokumenttype } from "@/db/schema";
import { dato as datoTekst } from "./format";
import { DOKUMENTTYPER } from "./kategorier";
import { nyttToken, sha256 } from "./oauth-krypto";
import { Valideringsfeil } from "./skjema";
import { krevBil, krevVedlegg } from "./tilgang";
import { absoluttSti } from "./uploads";

export const LENKE_TIMER = 24;
export const LENKE_MAKS_FILER = 20;

export function sjekkDokumenttype(t: unknown): Dokumenttype | null {
  if (t == null || t === "") return null;
  if (typeof t === "string" && (DOKUMENTTYPER as readonly string[]).includes(t)) return t as Dokumenttype;
  throw new Valideringsfeil(`Ukjent dokumenttype. Gyldige: ${DOKUMENTTYPER.join(", ")}.`);
}

/** Engangs opplastingslenke for én bil (og evt. én oppføring). Virker uten innlogging i 24 timer. */
export async function lagOpplastingslenke(
  userId: number,
  vehicleId: number,
  o: { entryId?: number | null; dokumenttype?: Dokumenttype | null } = {},
): Promise<{ token: string; utloper: Date }> {
  await krevBil(userId, vehicleId, "skriv");
  if (o.entryId) {
    const [e] = await db.select({ id: entry.id }).from(entry).where(and(eq(entry.id, o.entryId), eq(entry.vehicleId, vehicleId)));
    if (!e) throw new Valideringsfeil("Fant ikke oppføringen på denne bilen.");
  }
  await db.delete(opplastingslenke).where(lt(opplastingslenke.utloper, new Date()));
  const token = nyttToken(24);
  const utloper = new Date(Date.now() + LENKE_TIMER * 3_600_000);
  await db.insert(opplastingslenke).values({
    tokenHash: sha256(token),
    userId,
    vehicleId,
    entryId: o.entryId ?? null,
    dokumenttype: o.dokumenttype ?? null,
    utloper,
  });
  return { token, utloper };
}

/** Gyldig lenke med bil (for visning på opplastingssiden), eller null. */
export async function hentOpplastingslenke(token: string) {
  const [r] = await db
    .select({ lenke: opplastingslenke, bil: { id: vehicle.id, merke: vehicle.merke, modell: vehicle.modell, regnr: vehicle.regnr } })
    .from(opplastingslenke)
    .innerJoin(vehicle, and(eq(vehicle.id, opplastingslenke.vehicleId), isNull(vehicle.slettet)))
    // Lenken følger brukeren: den slutter å virke hvis brukeren deaktiveres eller mister skrivetilgangen
    .innerJoin(appUser, and(eq(appUser.id, opplastingslenke.userId), eq(appUser.aktiv, true)))
    .innerJoin(
      vehicleMember,
      and(eq(vehicleMember.userId, appUser.id), eq(vehicleMember.vehicleId, vehicle.id), inArray(vehicleMember.rolle, ["eier", "redigerer"])),
    )
    .where(and(eq(opplastingslenke.tokenHash, sha256(token)), gt(opplastingslenke.utloper, new Date())));
  if (!r) return null;
  const e = r.lenke.entryId
    ? (await db.select({ id: entry.id, dato: entry.dato, kategori: entry.kategori, belop: entry.belop }).from(entry).where(eq(entry.id, r.lenke.entryId)))[0] ?? null
    : null;
  return { ...r, entry: e };
}

export async function registrerBruktLenke(id: number, antall: number) {
  const [l] = await db.select().from(opplastingslenke).where(eq(opplastingslenke.id, id));
  if (!l) return;
  await db.update(opplastingslenke).set({ antallFiler: l.antallFiler + antall }).where(eq(opplastingslenke.id, id));
}

export async function settDokumenttype(userId: number, attachmentId: number, type: Dokumenttype | null) {
  const t = await krevVedlegg(userId, attachmentId, "skriv");
  if (!t) throw new Valideringsfeil("Fant ikke vedlegget.");
  await db.update(attachment).set({ dokumenttype: type }).where(eq(attachment.id, attachmentId));
  return t.vedlegg.vehicleId;
}

export interface DokumentMeta {
  tittel: string | null;
  dokumentDato: string | null;
  km: number | null;
  leverandor: string | null;
}

/** Rydder og validerer metadata fra skjema eller MCP. */
export function sjekkMeta(o: { tittel?: unknown; dokumentDato?: unknown; km?: unknown; leverandor?: unknown }): DokumentMeta {
  const tekst = (v: unknown, navn: string) => {
    const t = typeof v === "string" ? v.trim() : "";
    if (t.length > 200) throw new Valideringsfeil(`${navn} kan ha maks 200 tegn.`);
    return t || null;
  };
  const d = typeof o.dokumentDato === "string" && o.dokumentDato ? o.dokumentDato : null;
  if (d && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d)) {
    throw new Valideringsfeil("Dato må være en gyldig dato.");
  }
  const raa = typeof o.km === "string" ? o.km.replace(/\s/g, "") : o.km;
  const km = raa == null || raa === "" ? null : Number(raa);
  if (km != null && (!Number.isInteger(km) || km < 0 || km > 5_000_000)) throw new Valideringsfeil("Km-stand må være et helt tall.");
  if (km != null && !d) throw new Valideringsfeil("Fyll ut dato når du oppgir km-stand.");
  return { tittel: tekst(o.tittel, "Navnet"), dokumentDato: d, km, leverandor: tekst(o.leverandor, "Leverandør") };
}

/** Km fra et dokument må passe inn i historikken: ikke lavere enn før datoen, ikke høyere enn etter. */
export async function sjekkDokumentKm(vehicleId: number, m: DokumentMeta, attachmentId?: number) {
  if (m.km == null || !m.dokumentDato) return;
  const { dokumentDato: d } = m;
  const [bil] = await db.select().from(vehicle).where(eq(vehicle.id, vehicleId));
  if (bil?.startKm != null && m.km < bil.startKm) throw new Valideringsfeil(`Km-stand (${m.km}) kan ikke være lavere enn km ved kjøp (${bil.startKm}).`);
  const lagrede = await db
    .select({ dato: odometerReading.dato, km: odometerReading.km, kilde: odometerReading.kilde })
    .from(odometerReading)
    .where(
      and(
        eq(odometerReading.vehicleId, vehicleId),
        // Dokumentets egen avlesning holdes utenfor, så den kan rettes
        attachmentId == null ? undefined : or(isNull(odometerReading.attachmentId), ne(odometerReading.attachmentId, attachmentId)),
      ),
    );
  const andre = bil ? sikreAvlesninger(medBilavlesninger(bil, lagrede)) : [];
  const foer = Math.max(...andre.filter((a) => a.dato < d).map((a) => a.km));
  if (m.km < foer) {
    throw new Valideringsfeil(`Km-stand (${m.km}) er lavere enn en tidligere avlesning (${foer} km før ${datoTekst(d)}). Sjekk dato og km.`);
  }
  const etter = Math.min(...andre.filter((a) => a.dato > d).map((a) => a.km));
  if (m.km > etter) {
    throw new Valideringsfeil(`Km-stand (${m.km}) er høyere enn en senere avlesning (${etter} km etter ${datoTekst(d)}). Sjekk dato og km.`);
  }
}

/** Holder km-historikken i takt med dokumentet. Finnes samme dato og km fra før, lages ingen dublett. */
export async function synkDokumentKm(a: Pick<Attachment, "id" | "vehicleId" | "dokumentDato" | "km">) {
  await db.delete(odometerReading).where(eq(odometerReading.attachmentId, a.id));
  if (a.km == null || !a.dokumentDato) return;
  const [fins] = await db
    .select({ id: odometerReading.id })
    .from(odometerReading)
    .where(and(eq(odometerReading.vehicleId, a.vehicleId), eq(odometerReading.dato, a.dokumentDato), eq(odometerReading.km, a.km)))
    .limit(1);
  if (!fins) await db.insert(odometerReading).values({ vehicleId: a.vehicleId, attachmentId: a.id, dato: a.dokumentDato, km: a.km, kilde: "dokument" });
}

/** Etter sletting: et annet dokument med samme dato og km overtar avlesningen. */
export async function synkEtterSletting(slettet: Pick<Attachment, "vehicleId" | "dokumentDato" | "km">) {
  if (slettet.km == null || !slettet.dokumentDato) return;
  const [annet] = await db
    .select()
    .from(attachment)
    .where(and(eq(attachment.vehicleId, slettet.vehicleId), eq(attachment.dokumentDato, slettet.dokumentDato), eq(attachment.km, slettet.km)))
    .limit(1);
  if (annet) await synkDokumentKm(annet);
}

/** Lagrer metadata og type på et dokument, og oppdaterer km-historikken. */
export async function oppdaterDokument(userId: number, attachmentId: number, endring: DokumentMeta & { dokumenttype: Dokumenttype | null }) {
  const t = await krevVedlegg(userId, attachmentId, "skriv");
  if (!t) throw new Valideringsfeil("Fant ikke vedlegget.");
  await sjekkDokumentKm(t.vedlegg.vehicleId, endring, attachmentId);
  const [rad] = await db.update(attachment).set(endring).where(eq(attachment.id, attachmentId)).returning();
  await synkDokumentKm(rad!);
  // Ble avlesningen delt med et annet dokument før endringen, må det få sin egen
  await synkEtterSletting(t.vedlegg);
  return rad!;
}

export type DokumentInnhold =
  | { type: "bilde"; mime: "image/jpeg"; base64: string; bredde: number; hoyde: number }
  | { type: "tekst"; tekst: string; sider: number }
  | { type: "uten_tekst"; melding: string };

/**
 * Innholdet i et vedlegg til Claude: bilder skaleres ned (maks 1600 px, JPEG), PDF gir tekst.
 * Skannede PDF-er uten tekstlag gir ingen tekst.
 */
export async function lesDokument(userId: number, attachmentId: number): Promise<{ meta: typeof attachment.$inferSelect; innhold: DokumentInnhold }> {
  const t = await krevVedlegg(userId, attachmentId, "les");
  if (!t) throw new Valideringsfeil("Fant ikke vedlegget.");
  const a = t.vedlegg;
  const buf = await readFile(absoluttSti(a.filsti));
  if (a.type === "bilde") {
    try {
      const { data, info } = await sharp(buf, { failOn: "none" })
        .rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer({ resolveWithObject: true });
      return { meta: a, innhold: { type: "bilde", mime: "image/jpeg", base64: data.toString("base64"), bredde: info.width, hoyde: info.height } };
    } catch {
      return { meta: a, innhold: { type: "uten_tekst", melding: "Bildet kunne ikke leses (f.eks. HEIC). Last opp som JPEG." } };
    }
  }
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { totalPages, text } = await extractText(pdf, { mergePages: true });
  const tekst = (Array.isArray(text) ? text.join("\n") : text).replace(/[ \t]+/g, " ").trim();
  if (!tekst) return { meta: a, innhold: { type: "uten_tekst", melding: "PDF-en har ikke tekstlag (skannet). Be brukeren laste opp et bilde av den." } };
  return { meta: a, innhold: { type: "tekst", tekst: tekst.slice(0, 40_000), sider: totalPages } };
}
