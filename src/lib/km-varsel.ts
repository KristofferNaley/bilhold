import "server-only";
/** Månedlig påminnelse om km-stand. Kommer bare som push til dem som har slått det på, aldri på forsiden. */
import { and, eq, exists, isNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { appUser, odometerReading, pushAbonnement, vehicle, vehicleMember } from "@/db/schema";
import { iDag, leggTilDager, sisteDagForrigeMaaned } from "./dato";
import { MND_LANG } from "./format";
import { loggHendelse } from "./logg";
import { sendTilEnhet, type Abonnement, type Varsel } from "./push";
import { kanSkrive } from "./roller";

export const VARSEL_TIME = 9;
/** Var serveren nede den 1., sendes varselet likevel, men ikke så sent at tallet blir misvisende. */
export const SISTE_VARSELDAG = 5;
const NYLIG_DAGER = 3;

/** Er det tid for månedens varsel? Norsk tid. */
export function erVarseltid(naa: Date): boolean {
  const time = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", hour: "2-digit", hourCycle: "h23" }).format(naa));
  return Number(iDag(naa).slice(8)) <= SISTE_VARSELDAG && time >= VARSEL_TIME;
}

const og = (navn: string[]) => (navn.length < 2 ? (navn[0] ?? "") : `${navn.slice(0, -1).join(", ")} og ${navn[navn.length - 1]}`);

export function lagKmVarsel(biler: { id: number; navn: string }[], idag: string): Varsel {
  const forrige = MND_LANG[Number(sisteDagForrigeMaaned(idag).slice(5, 7)) - 1]!;
  return {
    tittel: "Hva er km-standen?",
    tekst: `Legg inn km for ${og(biler.map((b) => b.navn))}, så blir ${forrige} riktig.`,
    sti: biler.length === 1 ? `/registrer?bil=${biler[0]!.id}` : "/registrer",
  };
}

export function kmVarselBekreftelse(idag = iDag()): Varsel {
  const neste = MND_LANG[Number(idag.slice(5, 7)) % 12]!;
  return { tittel: "Varsler er på", tekst: `Du får neste påminnelse om km-stand 1. ${neste}.`, sti: "/registrer" };
}

/** Aktive biler brukeren kan skrive til, som ikke har fått en avlesning de siste dagene. */
async function bilerSomMangler(userId: number, idag: string) {
  const rader = await db
    .select({ id: vehicle.id, merke: vehicle.merke, modell: vehicle.modell, kallenavn: vehicle.kallenavn, kjopsdato: vehicle.kjopsdato, startKm: vehicle.startKm, rolle: vehicleMember.rolle })
    .from(vehicleMember)
    .innerJoin(vehicle, eq(vehicle.id, vehicleMember.vehicleId))
    .where(and(eq(vehicleMember.userId, userId), isNull(vehicle.slettet), isNull(vehicle.salgsdato)))
    .orderBy(vehicle.id);
  const siden = leggTilDager(idag, -NYLIG_DAGER);
  const res: { id: number; navn: string }[] = [];
  for (const b of rader.filter((r) => kanSkrive(r.rolle))) {
    // Km ved kjøp teller også, så en nykjøpt bil ikke gir varsel med en gang
    if (b.startKm != null && b.kjopsdato && b.kjopsdato >= siden) continue;
    const avl = await db.select({ dato: odometerReading.dato }).from(odometerReading).where(eq(odometerReading.vehicleId, b.id));
    if (!avl.some((a) => a.dato >= siden)) res.push({ id: b.id, navn: b.kallenavn ?? `${b.merke} ${b.modell}` });
  }
  return res;
}

/** Kjøres hver time. Hver bruker får høyst ett varsel i måneden. Returnerer hvor mange brukere som fikk det. */
export async function sendKmVarsler(naa = new Date(), send: (a: Abonnement, v: Varsel) => ReturnType<typeof sendTilEnhet> = sendTilEnhet): Promise<number> {
  if (!erVarseltid(naa)) return 0;
  const idag = iDag(naa);
  const maaned = idag.slice(0, 7);
  // Måneden merkes før sending, så to kjøringer samtidig ikke gir to varsler
  const brukere = await db
    .update(appUser)
    .set({ kmVarselMaaned: maaned })
    .where(
      and(
        eq(appUser.aktiv, true),
        or(isNull(appUser.kmVarselMaaned), ne(appUser.kmVarselMaaned, maaned)),
        exists(db.select().from(pushAbonnement).where(eq(pushAbonnement.userId, appUser.id))),
      ),
    )
    .returning({ id: appUser.id });
  let antall = 0;
  for (const { id } of brukere) {
    const biler = await bilerSomMangler(id, idag);
    if (biler.length === 0) continue;
    const enheter = await db.select().from(pushAbonnement).where(eq(pushAbonnement.userId, id));
    const svar = await Promise.all(enheter.map((e) => send(e, lagKmVarsel(biler, idag))));
    if (svar.includes("sendt")) antall++;
    // Nådde ingen fram på grunn av en forbigående feil, prøves det igjen neste time
    else if (svar.includes("feil")) await db.update(appUser).set({ kmVarselMaaned: null }).where(eq(appUser.id, id));
    await loggHendelse("system", "Km-varsel", { brukerId: id, ok: svar.includes("sendt") });
  }
  return antall;
}
