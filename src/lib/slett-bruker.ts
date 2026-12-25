import "server-only";
import { rm } from "node:fs/promises";
import path from "node:path";
import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { appUser, attachment, invitasjon, oauthClient, oauthToken, vehicle, vehicleMember, type AppUser } from "@/db/schema";
import { Valideringsfeil } from "./skjema";
import { UPLOAD_DIR, slettFilerFraDisk } from "./uploads";

/**
 * Sletter en bruker med alle data og filer. Biler brukeren eier alene slettes (også nylig slettede).
 * Biler med en annen eier beholdes; bare medlemskapet forsvinner.
 */
export async function slettBruker(admin: AppUser, userId: number): Promise<{ biler: number }> {
  if (!admin.erAdmin) throw new Valideringsfeil("Bare administrator kan slette brukere.");
  if (userId === admin.id) throw new Valideringsfeil("Du kan ikke slette deg selv.");

  const { bilIder, filer } = await db.transaction(async (tx) => {
    // Lås alle administratorer, så to samtidige slettinger ikke kan fjerne den siste
    const admins = await tx.select({ id: appUser.id }).from(appUser).where(and(eq(appUser.erAdmin, true), eq(appUser.aktiv, true))).for("update");
    const [u] = await tx.select().from(appUser).where(eq(appUser.id, userId)).for("update");
    if (!u) throw new Valideringsfeil("Fant ikke brukeren.");
    if (u.erAdmin && !admins.some((a) => a.id !== userId)) throw new Valideringsfeil("Kan ikke slette siste administrator.");

    const eide = await tx.select({ id: vehicleMember.vehicleId }).from(vehicleMember).where(and(eq(vehicleMember.userId, userId), eq(vehicleMember.rolle, "eier")));
    const delte = eide.length
      ? await tx
          .select({ id: vehicleMember.vehicleId })
          .from(vehicleMember)
          .where(and(inArray(vehicleMember.vehicleId, eide.map((b) => b.id)), eq(vehicleMember.rolle, "eier"), ne(vehicleMember.userId, userId)))
      : [];
    const bilIder = eide.map((b) => b.id).filter((id) => !delte.some((d) => d.id === id));

    let filer: { filsti: string; thumbFilsti: string | null }[] = [];
    if (bilIder.length) {
      filer = await tx.select({ filsti: attachment.filsti, thumbFilsti: attachment.thumbFilsti }).from(attachment).where(inArray(attachment.vehicleId, bilIder));
      await tx.delete(vehicle).where(inArray(vehicle.id, bilIder));
    }
    const klienter = (await tx.select({ id: oauthToken.clientId }).from(oauthToken).where(eq(oauthToken.userId, userId))).map((k) => k.id);
    // Invitasjonen brukeren kom inn med (notatet kan være navnet deres)
    await tx.delete(invitasjon).where(eq(invitasjon.bruktAv, userId));
    await tx.delete(appUser).where(eq(appUser.id, userId));
    for (const id of new Set(klienter)) {
      const [annen] = await tx.select({ id: oauthToken.id }).from(oauthToken).where(eq(oauthToken.clientId, id)).limit(1);
      if (!annen) await tx.delete(oauthClient).where(eq(oauthClient.id, id));
    }
    return { bilIder, filer };
  });

  // Etter at databasen er oppdatert, så en feil underveis ikke etterlater rader uten filer
  for (const f of filer) await slettFilerFraDisk(f);
  for (const id of bilIder) await rm(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, String(id)), { recursive: true, force: true });
  return { biler: bilIder.length };
}
