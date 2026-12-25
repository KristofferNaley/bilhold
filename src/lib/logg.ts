import "server-only";
/** Hendelseslogg for admin. Inneholder aldri passord, nøkler, regnr eller det brukeren har skrevet inn. */
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { appUser, hendelse, type HendelseType } from "@/db/schema";

export const LOGG_DAGER = 90;
const MAKS_RADER = 50_000;

/** Loggføring skal aldri få selve handlingen til å feile. */
export async function loggHendelse(type: HendelseType, detalj: string, i: { brukerId?: number | null; ok?: boolean } = {}): Promise<void> {
  if (!process.env.DATABASE_URL) return; // enhetstester uten database
  try {
    await db.insert(hendelse).values({ type, detalj, brukerId: i.brukerId ?? null, ok: i.ok ?? true });
  } catch (e) {
    console.error("Kunne ikke loggføre:", (e as Error).name);
  }
}

export async function hentHendelser(type?: HendelseType, antall = 100) {
  return db
    .select({ id: hendelse.id, tid: hendelse.tid, type: hendelse.type, ok: hendelse.ok, detalj: hendelse.detalj, bruker: appUser.navn })
    .from(hendelse)
    .leftJoin(appUser, eq(appUser.id, hendelse.brukerId))
    .where(type ? eq(hendelse.type, type) : undefined)
    .orderBy(desc(hendelse.tid), desc(hendelse.id))
    .limit(antall);
}

/** Hvor mange oppslag hos Vegvesenet som fikk svar siste 30 dager. */
export async function svvStatistikk() {
  const [r] = await db
    .select({
      antall: sql<number>`count(*)::int`,
      ok: sql<number>`(count(*) filter (where ${hendelse.ok}))::int`,
      sisteOk: sql<string | null>`max(${hendelse.tid}) filter (where ${hendelse.ok})`,
    })
    .from(hendelse)
    .where(and(eq(hendelse.type, "svv"), gte(hendelse.tid, new Date(Date.now() - 30 * 86_400_000))));
  return { antall: r?.antall ?? 0, ok: r?.ok ?? 0, sisteOk: r?.sisteOk ? new Date(r.sisteOk) : null };
}

/** Sletter det som er eldre enn lagringstiden, og holder tabellen under et tak. */
export async function ryddLogg(naa = new Date()): Promise<void> {
  await db.delete(hendelse).where(lt(hendelse.tid, new Date(naa.getTime() - LOGG_DAGER * 86_400_000)));
  await db.delete(hendelse).where(sql`${hendelse.id} <= (select max(id) from ${hendelse}) - ${MAKS_RADER}`);
}
