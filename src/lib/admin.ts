import "server-only";
/** Data til /admin. Kallere må ha sjekket krevAdmin() først. Viser aldri brukernes bildata. */
import { statfs } from "node:fs/promises";
import { and, desc, eq, max, min, notExists, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { appUser, attachment, oauthClient, oauthToken } from "@/db/schema";
import { backupStatus } from "./backupstatus";
import { hentHendelser, svvStatistikk } from "./logg";
import { tid } from "./tid";
import { svvStatus } from "./svv/nokkel";
import { UPLOAD_DIR } from "./uploads";

/** Alle tilkoblinger, én rad per klient og bruker. */
export async function alleTilkoblinger() {
  return db
    .select({
      id: oauthClient.id,
      navn: oauthClient.navn,
      brukerId: appUser.id,
      bruker: appUser.navn,
      opprettet: min(oauthToken.opprettet),
      sistBrukt: max(oauthToken.sistBrukt),
    })
    .from(oauthToken)
    .innerJoin(oauthClient, eq(oauthClient.id, oauthToken.clientId))
    .innerJoin(appUser, eq(appUser.id, oauthToken.userId))
    .groupBy(oauthClient.id, appUser.id)
    .orderBy(desc(max(oauthToken.sistBrukt)));
}

export async function fjernTilkobling(klientId: string, userId: number) {
  await db.delete(oauthToken).where(and(eq(oauthToken.clientId, klientId), eq(oauthToken.userId, userId)));
  await db
    .delete(oauthClient)
    .where(and(eq(oauthClient.id, klientId), notExists(db.select().from(oauthToken).where(eq(oauthToken.clientId, klientId)))));
}

const LITE_PLASS = 1024 ** 3;

export function visStorrelse(byte: number): string {
  const enheter = ["B", "kB", "MB", "GB", "TB"];
  let v = byte;
  let i = 0;
  while (v >= 1024 && i < enheter.length - 1) {
    v /= 1024;
    i++;
  }
  return `${new Intl.NumberFormat("nb-NO", { maximumFractionDigits: i < 2 ? 0 : 1 }).format(v)} ${enheter[i]}`;
}

/** Bare tall appen faktisk kan måle. */
export async function oversikt() {
  const start = performance.now();
  const db_ = await db.execute<{ byte: string }>(sql`select pg_database_size(current_database())::text as byte`);
  const ms = Math.max(1, Math.round(performance.now() - start));
  const [filer] = await db.select({ byte: sum(attachment.storrelse), antall: sql<number>`count(*)::int` }).from(attachment);
  // Mappen finnes ikke før første opplasting i en lokal installasjon
  const disk = await statfs(UPLOAD_DIR).catch(() => null);
  const ledig = disk ? disk.bavail * disk.bsize : null;
  const svv = await svvStatus();

  const [backup, svvOppslag, hendelser] = await Promise.all([backupStatus(), svvStatistikk(), hentHendelser(undefined, 6)]);

  const handling: { tekst: string; href?: string }[] = [];
  if (!backup) handling.push({ tekst: "Ingen backup er registrert. Sett opp scripts/backup.sh, se README." });
  else if (backup.forGammel) handling.push({ tekst: `Siste vellykkede backup er fra ${tid(backup.tid)}. Sjekk at jobben kjører.` });
  if (svv.satt && !svv.leselig) handling.push({ tekst: "SVV-nøkkelen kan ikke leses. Legg den inn på nytt.", href: "/admin/integrasjoner" });
  if (ledig != null && ledig < LITE_PLASS) handling.push({ tekst: `Lite ledig plass for opplastede filer (${visStorrelse(ledig)}).` });
  if (!process.env.APP_URL?.trim() && !process.env.PUBLIC_URL?.trim()) handling.push({ tekst: "APP_URL er ikke satt i .env. Lenker bygges da fra forespørselen." });

  return {
    handling,
    database: { ms, byte: Number(db_.rows[0]?.byte ?? 0) },
    lager: { byte: Number(filer?.byte ?? 0), antall: filer?.antall ?? 0, ledig },
    svv,
    svvOppslag,
    backup,
    hendelser,
  };
}
