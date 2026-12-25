import "server-only";
/** Det «Min konto» viser. Alt er avgrenset til den innloggede brukeren. */
import { and, count, desc, eq, max } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { oauthClient, oauthToken, type AppUser } from "@/db/schema";
import { mcpUrl, offentligUrl } from "./oauth";
import { SLETTET_BIL_DAGER, slettedeBiler } from "./tjenester";

export async function hentTilkoblinger(userId: number) {
  return db
    .select({ id: oauthClient.id, navn: oauthClient.navn, opprettet: oauthClient.opprettet, sistBrukt: max(oauthToken.sistBrukt), tokens: count(oauthToken.id) })
    .from(oauthClient)
    .innerJoin(oauthToken, and(eq(oauthToken.clientId, oauthClient.id), eq(oauthToken.userId, userId)))
    .groupBy(oauthClient.id)
    .orderBy(desc(oauthClient.opprettet));
}

export async function hentKontoData(bruker: AppUser) {
  const [tilkoblinger, slettede, h] = await Promise.all([hentTilkoblinger(bruker.id), slettedeBiler(bruker.id), headers()]);
  return {
    navn: bruker.navn,
    epost: bruker.epost,
    fristDager: bruker.fristDager,
    mcpAdresse: mcpUrl(offentligUrl(new Request("http://x", { headers: h }))),
    tilkoblinger: tilkoblinger.map(({ id, navn, opprettet, sistBrukt }) => ({ id, navn, opprettet, sistBrukt })),
    slettedeBiler: slettede.map((b) => ({ id: b.id, merke: b.merke, modell: b.modell, regnr: b.regnr, slettet: b.slettet })),
    slettetDager: SLETTET_BIL_DAGER,
  };
}

export type KontoData = Awaited<ReturnType<typeof hentKontoData>>;
