import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { attachment, entry, vehicle, vehicleMember, type Vehicle } from "@/db/schema";
import { harTilgang, type Nivaa, type Rolle } from "./roller";
import { Valideringsfeil } from "./skjema";

export type { Nivaa, Rolle };

/** Brukerens rolle på en bil, eller null hvis brukeren ikke har tilgang. */
export async function rolleFor(userId: number, vehicleId: number): Promise<Rolle | null> {
  const [m] = await db
    .select({ rolle: vehicleMember.rolle })
    .from(vehicleMember)
    .innerJoin(vehicle, eq(vehicle.id, vehicleMember.vehicleId))
    .where(and(eq(vehicleMember.userId, userId), eq(vehicleMember.vehicleId, vehicleId), isNull(vehicle.slettet)));
  return m?.rolle ?? null;
}

/**
 * Henter bilen hvis brukeren har nødvendig tilgang. Ellers kastes samme feil som for en bil som
 * ikke finnes, så andres bil-id-er ikke lekker.
 */
export async function krevBil(userId: number, vehicleId: number, nivaa: Nivaa = "les"): Promise<{ bil: Vehicle; rolle: Rolle }> {
  const [r] = await db
    .select({ bil: vehicle, rolle: vehicleMember.rolle })
    .from(vehicle)
    .innerJoin(vehicleMember, and(eq(vehicleMember.vehicleId, vehicle.id), eq(vehicleMember.userId, userId)))
    .where(and(eq(vehicle.id, vehicleId), isNull(vehicle.slettet)));
  if (!r) throw new Valideringsfeil(`Fant ingen bil med id ${vehicleId}.`);
  if (!harTilgang(r.rolle, nivaa)) {
    throw new Valideringsfeil(nivaa === "eier" ? "Bare eieren kan gjøre dette." : "Du har bare lesetilgang til denne bilen.");
  }
  return r;
}

/** Som krevBil, men returnerer null i stedet for å kaste (for sider som skal gi 404). */
export async function finnBil(userId: number, vehicleId: number, nivaa: Nivaa = "les") {
  try {
    return await krevBil(userId, vehicleId, nivaa);
  } catch (e) {
    if (e instanceof Valideringsfeil) return null;
    throw e;
  }
}

/** Oppføring + tilgang via bilen den hører til. */
export async function krevOppforing(userId: number, entryId: number, nivaa: Nivaa = "les") {
  const [e] = await db.select().from(entry).where(eq(entry.id, entryId));
  if (!e) throw new Valideringsfeil("Fant ikke oppføringen.");
  const { bil, rolle } = await krevBil(userId, e.vehicleId, nivaa).catch(() => {
    throw new Valideringsfeil("Fant ikke oppføringen.");
  });
  return { entry: e, bil, rolle };
}

/** Vedlegg + tilgang via bilen det hører til. */
export async function krevVedlegg(userId: number, attachmentId: number, nivaa: Nivaa = "les") {
  const [a] = await db.select().from(attachment).where(eq(attachment.id, attachmentId));
  if (!a) return null;
  const t = await finnBil(userId, a.vehicleId, nivaa);
  return t ? { vedlegg: a, ...t } : null;
}
