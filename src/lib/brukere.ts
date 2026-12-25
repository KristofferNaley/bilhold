import "server-only";
import { and, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { appUser, invitasjon, oauthCode, oauthToken, opplastingslenke, vehicleMember, type AppUser } from "@/db/schema";
import { hashPassord, normaliserEpost, sjekkPassordKrav } from "./auth";
import { nyttToken, sha256 } from "./oauth-krypto";
import { Valideringsfeil } from "./skjema";

export const INVITASJON_DAGER = 7;
const EPOST = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validerEpost(e: string): string {
  const n = normaliserEpost(e);
  if (!EPOST.test(n) || n.length > 200) throw new Valideringsfeil("Skriv inn en gyldig e-postadresse.");
  return n;
}

export function validerNavn(n: string): string {
  const t = n.trim();
  if (!t) throw new Valideringsfeil("Navn må fylles ut.");
  if (t.length > 100) throw new Valideringsfeil("Navnet er for langt.");
  return t;
}

async function epostLedig(epost: string, unntattId?: number) {
  const [u] = await db.select({ id: appUser.id }).from(appUser).where(eq(appUser.epost, epost));
  if (u && u.id !== unntattId) throw new Valideringsfeil("E-postadressen er allerede i bruk.");
}

// --- Invitasjoner ---

/** Lager en invitasjon. Lenken (token) vises bare én gang; databasen har bare hashen. */
export async function lagInvitasjon(admin: AppUser, notat: string | null): Promise<string> {
  const token = nyttToken(24);
  await db.insert(invitasjon).values({
    tokenHash: sha256(token),
    notat: notat?.trim().slice(0, 200) || null,
    opprettetAv: admin.id,
    utloper: new Date(Date.now() + INVITASJON_DAGER * 86_400_000),
  });
  return token;
}

export async function gyldigInvitasjon(token: string) {
  const [i] = await db
    .select()
    .from(invitasjon)
    .where(and(eq(invitasjon.tokenHash, sha256(token)), isNull(invitasjon.bruktTidspunkt), gt(invitasjon.utloper, new Date())));
  return i ?? null;
}

export async function aktiveInvitasjoner() {
  return db
    .select()
    .from(invitasjon)
    .where(and(isNull(invitasjon.bruktTidspunkt), gt(invitasjon.utloper, new Date())))
    .orderBy(desc(invitasjon.opprettet));
}

export async function trekkInvitasjon(id: number) {
  await db.delete(invitasjon).where(and(eq(invitasjon.id, id), isNull(invitasjon.bruktTidspunkt)));
}

/** Oppretter bruker fra invitasjon. Invitasjonen markeres brukt i samme transaksjon. */
export async function brukInvitasjon(token: string, d: { navn: string; epost: string; passord: string }): Promise<AppUser> {
  const navn = validerNavn(d.navn);
  const epost = validerEpost(d.epost);
  const pk = sjekkPassordKrav(d.passord);
  if (pk) throw new Valideringsfeil(pk);
  await epostLedig(epost);
  const hash = await hashPassord(d.passord);
  return db.transaction(async (tx) => {
    // Lås invitasjonen: bare én kan bruke den
    const [i] = await tx
      .update(invitasjon)
      .set({ bruktTidspunkt: new Date() })
      .where(and(eq(invitasjon.tokenHash, sha256(token)), isNull(invitasjon.bruktTidspunkt), gt(invitasjon.utloper, new Date())))
      .returning();
    if (!i) throw new Valideringsfeil("Invitasjonen er ugyldig, utløpt eller allerede brukt.");
    const [u] = await tx.insert(appUser).values({ epost, navn, passordHash: hash }).returning();
    await tx.update(invitasjon).set({ bruktAv: u!.id }).where(eq(invitasjon.id, i.id));
    return u!;
  });
}

// --- Brukere ---

export async function alleBrukere() {
  return db
    .select({
      id: appUser.id,
      navn: appUser.navn,
      epost: appUser.epost,
      erAdmin: appUser.erAdmin,
      aktiv: appUser.aktiv,
      sistInnlogget: appUser.sistInnlogget,
      opprettet: appUser.opprettet,
      biler: sql<number>`(select count(*)::int from ${vehicleMember} where ${vehicleMember.userId} = ${appUser.id})`,
    })
    .from(appUser)
    .orderBy(appUser.id);
}

export async function oppdaterProfil(u: AppUser, d: { navn: string; epost: string }) {
  const navn = validerNavn(d.navn);
  // "admin" er lov for den opprinnelige admin-brukeren til den setter en ekte e-post
  const epost = normaliserEpost(d.epost) === "admin" && u.epost === "admin" ? "admin" : validerEpost(d.epost);
  await epostLedig(epost, u.id);
  await db.update(appUser).set({ navn, epost }).where(eq(appUser.id, u.id));
}

/** Deaktiverer eller aktiverer en bruker. Deaktivering logger ut og kobler fra Claude med en gang. */
export async function settAktiv(admin: AppUser, userId: number, aktiv: boolean) {
  if (userId === admin.id) throw new Valideringsfeil("Du kan ikke deaktivere deg selv.");
  if (!aktiv) {
    const [{ admins }] = (await db
      .select({ admins: count() })
      .from(appUser)
      .where(and(eq(appUser.erAdmin, true), eq(appUser.aktiv, true)))) as [{ admins: number }];
    const [m] = await db.select({ erAdmin: appUser.erAdmin }).from(appUser).where(eq(appUser.id, userId));
    if (m?.erAdmin && admins <= 1) throw new Valideringsfeil("Kan ikke deaktivere siste admin.");
  }
  await db
    .update(appUser)
    .set({ aktiv, sessionVersjon: sql`${appUser.sessionVersjon} + 1` })
    .where(eq(appUser.id, userId));
  if (!aktiv) {
    await db.delete(oauthToken).where(eq(oauthToken.userId, userId));
    await db.delete(oauthCode).where(eq(oauthCode.userId, userId));
    await db.delete(opplastingslenke).where(eq(opplastingslenke.userId, userId));
  }
}
