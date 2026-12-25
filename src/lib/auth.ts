import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appUser, type AppUser } from "@/db/schema";
import { loggHendelse } from "./logg";
import { SESSION_COOKIE, SESSION_VARIGHET_SEK, lagSessionToken, lesSession } from "./session";

export const MIN_PASSORD = 10;

export const normaliserEpost = (e: string) => e.trim().toLowerCase();

/** Innlogget og aktiv bruker for denne forespørselen, eller null. */
export const hentBruker = cache(async (): Promise<AppUser | null> => {
  const c = await cookies();
  const s = await lesSession(c.get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const [u] = await db.select().from(appUser).where(eq(appUser.id, s.userId));
  if (!u || !u.aktiv || u.sessionVersjon !== s.versjon) return null;
  return u;
});

export async function erInnlogget(): Promise<boolean> {
  return (await hentBruker()) != null;
}

/** Kalles i hver side, server action og route handler. Proxy alene er ikke nok. */
export async function krevBruker(): Promise<AppUser> {
  const u = await hentBruker();
  if (!u) redirect("/login");
  return u;
}

export async function krevAdmin(): Promise<AppUser> {
  const u = await krevBruker();
  if (!u.erAdmin) redirect("/");
  return u;
}

export async function hashPassord(passord: string): Promise<string> {
  return bcrypt.hash(passord, 12);
}

export function sjekkPassordKrav(passord: string): string | null {
  if (passord.length < MIN_PASSORD) return `Passordet må være minst ${MIN_PASSORD} tegn.`;
  if (passord.length > 200) return "Passordet er for langt.";
  return null;
}

// Brems mot gjetting per e-post, pluss et globalt tak. Lever i minnet (én prosess).
const forsok = new Map<string, { feil: number; sperretTil: number }>();
let globaleFeil: number[] = [];

// Gyldig hash for et tilfeldig passord: ukjent e-post bruker like lang tid som feil passord
let dummyHash: Promise<string> | null = null;
const hentDummyHash = () => (dummyHash ??= bcrypt.hash(crypto.randomUUID(), 12));

/** Sjekker e-post og passord. Returnerer brukeren, eller en feilmelding. */
export async function sjekkInnlogging(epostInn: string, passord: string): Promise<AppUser | { feil: string }> {
  const epost = normaliserEpost(epostInn);
  const naa = Date.now();
  globaleFeil = globaleFeil.filter((t) => naa - t < 60_000);
  const f = forsok.get(epost);
  // Forsøk mens sperren varer loggføres ikke, ellers kunne loggen fylles opp utenfra
  if ((f && naa < f.sperretTil) || globaleFeil.length >= 30) return { feil: "For mange forsøk. Vent litt og prøv igjen." };

  const [u] = await db.select().from(appUser).where(eq(appUser.epost, epost));
  const ok = await bcrypt.compare(passord, u?.passordHash ?? (await hentDummyHash()));
  if (u && ok && u.aktiv && u.passordHash) {
    forsok.delete(epost);
    await loggHendelse("innlogging", "Logget inn", { brukerId: u.id });
    return u;
  }
  globaleFeil.push(naa);
  const ny = { feil: (f?.feil ?? 0) + 1, sperretTil: 0 };
  if (ny.feil >= 5) {
    ny.sperretTil = naa + 60_000;
    ny.feil = 0;
  }
  forsok.set(epost, ny);
  // Det som ble skrevet inn lagres ikke: feltet kan inneholde et passord ved en feiltakelse
  await loggHendelse("innlogging", u ? "Mislykket innlogging" : "Mislykket innlogging, ukjent e-post", { brukerId: u?.id, ok: false });
  await new Promise((r) => setTimeout(r, 400));
  return { feil: "Feil e-post eller passord." };
}

/** Bekreft passordet til en allerede innlogget bruker (f.eks. ved passordbytte). */
export async function bekreftPassord(u: AppUser, passord: string): Promise<boolean> {
  return !!u.passordHash && (await bcrypt.compare(passord, u.passordHash));
}

async function erHttps(): Promise<boolean> {
  const h = await headers();
  return (h.get("x-forwarded-proto") ?? "").split(",")[0]?.trim() === "https";
}

export async function startSession(u: AppUser): Promise<void> {
  const c = await cookies();
  c.set(SESSION_COOKIE, await lagSessionToken(u.id, u.sessionVersjon), {
    httpOnly: true,
    sameSite: "lax",
    secure: await erHttps(),
    path: "/",
    maxAge: SESSION_VARIGHET_SEK,
  });
  await db.update(appUser).set({ sistInnlogget: new Date() }).where(eq(appUser.id, u.id));
}

export async function avsluttSession(): Promise<void> {
  const c = await cookies();
  c.delete(SESSION_COOKIE);
}

/** Setter nytt passord og ugyldiggjør alle andre sesjoner. Returnerer oppdatert bruker. */
export async function settPassord(userId: number, passord: string): Promise<AppUser> {
  const [u] = await db
    .update(appUser)
    .set({ passordHash: await hashPassord(passord), sessionVersjon: sql`${appUser.sessionVersjon} + 1` })
    .where(eq(appUser.id, userId))
    .returning();
  return u!;
}
