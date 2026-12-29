import "server-only";
/** Web push: nøkler, abonnementer og sending. Innholdet krypteres til enheten, så varslingstjenesten ikke kan lese det. */
import { and, eq } from "drizzle-orm";
import * as webpush from "web-push";
import { z } from "zod";
import { db } from "@/db";
import { innstilling, pushAbonnement } from "@/db/schema";
import { dekrypter, krypter } from "./hemmelighet";
import { Valideringsfeil } from "./skjema";

const VAPID_NOKKEL = "vapid";
type Vapid = { publicKey: string; privateKey: string };
export type Abonnement = Pick<typeof pushAbonnement.$inferSelect, "id" | "endepunkt" | "p256dh" | "auth">;

export interface Varsel {
  tittel: string;
  tekst: string;
  /** Intern sti som åpnes når man trykker på varselet */
  sti: string;
}

/** Nøkkelparet som identifiserer denne installasjonen. Lages første gang det trengs. */
export async function hentVapid(): Promise<Vapid> {
  return db.transaction(async (tx) => {
    const les = async () => (await tx.select().from(innstilling).where(eq(innstilling.nokkel, VAPID_NOKKEL)).for("update"))[0];
    const r = await les();
    const klar = r && dekrypter(r.verdi);
    if (klar) return JSON.parse(klar) as Vapid;
    const verdi = krypter(JSON.stringify(webpush.generateVAPIDKeys()));
    if (r) {
      // APP_SECRET er byttet. Abonnementene hører til det gamle paret og kan ikke brukes mer.
      await tx.delete(pushAbonnement);
      await tx.update(innstilling).set({ verdi, oppdatert: new Date() }).where(eq(innstilling.nokkel, VAPID_NOKKEL));
    } else {
      // Kommer en annen forespørsel først, gjelder dens nøkkelpar
      await tx.insert(innstilling).values({ nokkel: VAPID_NOKKEL, verdi }).onConflictDoNothing();
    }
    return JSON.parse(dekrypter((await les())!.verdi)!) as Vapid;
  });
}

const TJENESTER = ["fcm.googleapis.com", "push.apple.com", "push.services.mozilla.com", "notify.windows.com"];

/** Serveren sender til adressen, så bare kjente varslingstjenester godtas. Ellers kunne den brukes til å nå det interne nettet. */
export function gyldigEndepunkt(adresse: string): boolean {
  try {
    const u = new URL(adresse);
    return u.protocol === "https:" && !u.port && !u.username && TJENESTER.some((t) => u.hostname === t || u.hostname.endsWith(`.${t}`));
  } catch {
    return false;
  }
}

const abonnementSkjema = z.object({
  endpoint: z.string().max(2000).refine(gyldigEndepunkt),
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}=*$/), auth: z.string().regex(/^[\w-]{20,30}=*$/) }),
});

export async function lagreAbonnement(userId: number, inn: unknown): Promise<Abonnement> {
  const p = abonnementSkjema.safeParse(inn);
  if (!p.success) throw new Valideringsfeil("Nettleseren bruker en varslingstjeneste Bilhold ikke støtter.");
  const rad = { userId, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth };
  const [r] = await db
    .insert(pushAbonnement)
    .values({ ...rad, endepunkt: p.data.endpoint })
    .onConflictDoUpdate({ target: pushAbonnement.endepunkt, set: rad })
    .returning();
  return r!;
}

export async function fjernAbonnement(userId: number, endepunkt: string): Promise<void> {
  await db.delete(pushAbonnement).where(and(eq(pushAbonnement.userId, userId), eq(pushAbonnement.endepunkt, endepunkt)));
}

/** Avsender i nøkkelen. Må være https eller mailto; Apple avviser localhost. */
function avsender(): string {
  const url = process.env.APP_URL?.trim() || process.env.PUBLIC_URL?.trim() || "";
  return url.startsWith("https://") ? url : "https://github.com/KristofferNaley/bilhold";
}

/** «borte» = enheten har slått av varsler eller slettet appen. Da er abonnementet fjernet. */
export async function sendTilEnhet(a: Abonnement, v: Varsel): Promise<"sendt" | "borte" | "feil"> {
  try {
    const nokler = await hentVapid();
    await webpush.sendNotification({ endpoint: a.endepunkt, keys: { p256dh: a.p256dh, auth: a.auth } }, JSON.stringify(v), {
      vapidDetails: { subject: avsender(), ...nokler },
      TTL: 3 * 24 * 60 * 60, // leveres senere hvis telefonen er av
      timeout: 10_000,
    });
    return "sendt";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await db.delete(pushAbonnement).where(eq(pushAbonnement.id, a.id));
      return "borte";
    }
    // Adressen er hemmelig og skal ikke i loggen
    console.error("Push-varsel feilet:", status ?? (e as { code?: string }).code ?? (e as Error).name);
    return "feil";
  }
}
