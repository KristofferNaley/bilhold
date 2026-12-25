import "server-only";
/** Førstegangsoppsett: administratoren opprettes én gang, med koden fra serverloggen. */
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { appUser, innstilling, type AppUser } from "@/db/schema";
import { hashPassord } from "./auth";
import { OPPSETT_NOKKEL, hashOppsettskode } from "./oppsettskode";

/** Sant så lenge ingen bruker har passord. */
export async function trengerOppsett(): Promise<boolean> {
  const [u] = await db.select({ id: appUser.id }).from(appUser).where(isNotNull(appUser.passordHash)).limit(1);
  return !u;
}

export async function fullforOppsett(i: { kode: string; navn: string; epost: string; passord: string }): Promise<AppUser | { feil: string }> {
  const passordHash = await hashPassord(i.passord);
  return db.transaction(async (tx) => {
    // Koden slettes i samme transaksjon. To samtidige forsøk kan derfor ikke begge lykkes.
    const brukt = await tx
      .delete(innstilling)
      .where(and(eq(innstilling.nokkel, OPPSETT_NOKKEL), eq(innstilling.verdi, hashOppsettskode(i.kode))))
      .returning();
    const [finnes] = await tx.select({ id: appUser.id }).from(appUser).where(isNotNull(appUser.passordHash)).limit(1);
    if (brukt.length === 0 || finnes) return { feil: "Feil engangskode. Se den nyeste i serverloggen." };

    const verdier = { epost: i.epost, navn: i.navn, passordHash, erAdmin: true, aktiv: true };
    const [plassholder] = await tx
      .select({ id: appUser.id })
      .from(appUser)
      .where(and(eq(appUser.erAdmin, true), isNull(appUser.passordHash)))
      .orderBy(appUser.id)
      .limit(1);
    const [u] = plassholder
      ? await tx.update(appUser).set(verdier).where(eq(appUser.id, plassholder.id)).returning()
      : await tx.insert(appUser).values(verdier).returning();
    return u!;
  });
}
