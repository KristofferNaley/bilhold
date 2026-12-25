/**
 * Seed med fiktive data: 4 biler og ca. 20 oppføringer på admin-brukeren, og en egen
 * testbruker (kompis@eksempel.no) med én bil, slik at du kan se at brukerne er adskilt.
 *
 *   npm run db:seed            # nekter hvis det allerede finnes biler
 *   npm run db:seed -- --reset # TØMMER ALLE biler og alle brukere unntatt admin først
 *
 * Testbrukerens passord: SEED_PASSORD, ellers et tilfeldig som skrives ut.
 * Bil 4 er aktiv og har bevisst ingen verdivurdering, så du ser "ikke beregnet".
 */
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "./index";
import { opprettOppforing } from "./queries";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { appUser, vehicle, vehicleMember, odometerReading, valuation, reminder, type Kategori, type DatoPresisjon } from "./schema";

const kr = (n: number) => Math.round(n * 100);

type SeedEntry = [
  dato: string,
  km: number | null,
  kategori: Kategori,
  belopKr: number,
  verksted: string | null,
  notat: string | null,
  presisjon?: DatoPresisjon,
  kilde?: string,
];

const biler: Array<{
  bil: typeof vehicle.$inferInsert;
  entries: SeedEntry[];
  avlesninger?: Array<[string, number]>;
  verdi?: Array<[string, number, string]>;
  paaminnelser?: Array<typeof reminder.$inferInsert>;
}> = [
  {
    bil: {
      regnr: "XA10001", merke: "Toyota", modell: "Corolla 1.6 VVT-i", aarsmodell: 2009, drivstofftype: "Bensin",
      kjopsdato: "2012-05-10", kjopspris: kr(95_000), startKm: 98_000,
      salgsdato: "2015-08-20", avslutning: "vraket", salgspris: kr(3_000), sluttKm: 156_400,
      notat: "Første bil. Rustet i bakskjermene, levert til vrakmottak.",
      selger: "Privat (Finn.no)", tilbehor: "Vinterhjul på stålfelg",
    },
    entries: [
      ["2012-10-15", 108_200, "dekk", 4_200, "Dekkmann Bergen", "Vinterdekk, piggfrie"],
      ["2013-04-22", 117_900, "service", 3_450, "Bilverksted AS", "Oljeskift og filter"],
      ["2014-02-10", 131_300, "eu_kontroll", 950, "Kontrollsenteret", "Godkjent uten anmerkning"],
      ["2014-09-03", 139_800, "reparasjon", 6_800, "Bilverksted AS", "Bremseskiver og klosser foran"],
      ["2015-01-15", 147_000, "forsikring", 7_900, null, "Årspremie"],
    ],
  },
  {
    bil: {
      regnr: "XB20002", merke: "Volvo", modell: "V70 D4", aarsmodell: 2011, drivstofftype: "Diesel",
      kjopsdato: "2015-09-01", kjopspris: kr(165_000), startKm: 120_500,
      salgsdato: "2019-06-15", salgspris: kr(98_000), sluttKm: 205_300,
      notat: "Familiebil med hengerfeste.",
    },
    entries: [
      ["2016-03-14", 141_000, "service", 6_900, "Volvo Bilsenter", "Stor service"],
      ["2016-11-02", 152_400, "dekk", 9_800, "Dekkmann Bergen", "Nye vinterdekk"],
      ["2017-05-20", 163_100, "reparasjon", 14_500, "Volvo Bilsenter", "Registerreim og vannpumpe"],
      ["2017-06-01", null, "tilbehor", 3_200, "Biltema", "Takboks", "maaned", "regneark"],
      ["2015-09-01", null, "forsikring", 8_400, null, "Forsikring, år ukjent", "eierperiode", "regneark"],
      ["2018-01-12", 178_900, "eu_kontroll", 1_050, "Kontrollsenteret", null],
      ["2018-09-30", 190_500, "service", 5_600, "Volvo Bilsenter", null],
    ],
    verdi: [["2018-06-01", 115_000, "Finn.no, sammenlignbare"]],
  },
  {
    bil: {
      regnr: "EL30003", merke: "Volkswagen", modell: "e-Golf", aarsmodell: 2016, drivstofftype: "Elektrisk",
      kjopsdato: "2019-07-01", kjopspris: kr(189_000), startKm: 42_000,
      salgsdato: "2023-03-10", salgspris: kr(118_000), sluttKm: 98_700,
    },
    entries: [
      ["2020-02-18", 58_300, "service", 2_400, "VW Bergen", "Bremsevæske, pollenfilter"],
      ["2020-10-25", 63_900, "dekk", 7_400, "Dekkmann Bergen", null],
      ["2021-06-08", 74_200, "bompenger", 4_800, null, "Bompenger halvår (AutoPASS)"],
      ["2022-01-20", 85_100, "eu_kontroll", 1_100, "Kontrollsenteret", null],
    ],
    verdi: [
      ["2021-01-01", 160_000, "Eget estimat"],
      ["2022-06-01", 135_000, "Bilhandler"],
    ],
  },
  {
    bil: {
      regnr: "EL40004", merke: "Škoda", modell: "Enyaq iV 80", aarsmodell: 2021, drivstofftype: "Elektrisk",
      kjopsdato: "2023-03-15", kjopspris: kr(389_000), startKm: 28_400,
      euFrist: "2026-11-25", euSistGodkjent: "2024-11-12",
      notat: "Nåværende bil.",
    },
    entries: [
      ["2023-10-20", 39_800, "dekk", 12_900, "Dekkmann Bergen", "Vinterhjul komplett"],
      ["2024-03-01", 45_200, "service", 3_900, "Škoda Bergen", "Årlig service"],
      ["2024-11-12", 56_000, "eu_kontroll", 1_190, "Kontrollsenteret", "Godkjent"],
      ["2025-06-15", 63_400, "reparasjon", 2_350, "Škoda Bergen", "Byttet vindusviskermotor (garanti dekket deler)"],
      ["2026-01-10", null, "forsikring", 11_400, null, "Årspremie"],
      ["2026-03-05", 66_900, "service", 4_250, "Škoda Bergen", null],
      ["2026-09-18", 70_100, "bompenger", 1_640, null, "Ferjebillett og bom"],
    ],
    avlesninger: [["2026-11-01", 71_200]],
    paaminnelser: [
      // Neste 2027-03-05 / 96 900 km: ok
      { vehicleId: 0, type: "service", intervallKm: 30_000, intervallMnd: 12, sistUtfortDato: "2026-03-05", sistUtfortKm: 66_900, aktiv: true },
      // 62 000 + 10 000 = 72 000 → 800 km igjen ved 71 200: "snart"
      { vehicleId: 0, type: "dekkrotasjon", intervallKm: 10_000, sistUtfortDato: "2025-05-01", sistUtfortKm: 62_000, aktiv: true },
      // 2026-05-20 + 6 mnd = 2026-11-20: "snart" (relativt til 04.11.2026)
      { vehicleId: 0, type: "dekkskift", intervallMnd: 6, sistUtfortDato: "2026-05-20", aktiv: true },
      { vehicleId: 0, type: "eu_kontroll", aktiv: true },
    ],
  },
  {
    bil: {
      regnr: "KO50005", merke: "Toyota", modell: "RAV4 Hybrid", aarsmodell: 2020, drivstofftype: "Bensin / Elektrisk",
      kjopsdato: "2024-04-10", kjopspris: kr(329_000), startKm: 61_000,
      notat: "Testbrukerens bil – skal ikke synes for admin.",
    },
    entries: [
      ["2024-10-15", 70_200, "dekk", 9_900, "Dekkhotellet", "Vinterdekk"],
      ["2025-04-20", 78_900, "service", 5_200, "Toyota Bergen", null],
      ["2026-04-22", 92_300, "service", 5_450, "Toyota Bergen", null],
    ],
    avlesninger: [["2026-10-30", 98_100]],
  },
];

async function main() {
  const reset = process.argv.includes("--reset");
  const [{ n }] = (await db.execute<{ n: number }>(sql`select count(*)::int as n from vehicle`)).rows as [{ n: number }];
  if (n > 0 && !reset) {
    console.error(`Databasen har allerede ${n} biler. Kjør med --reset for å tømme alt først.`);
    process.exit(1);
  }
  if (reset) {
    await db.execute(
      sql`truncate table attachment, odometer_reading, entry, valuation, reminder, vehicle_member, vehicle restart identity cascade`,
    );
    await db.execute(sql`delete from app_user where not er_admin`);
  }

  const [admin] = await db.select().from(appUser).where(eq(appUser.erAdmin, true)).orderBy(appUser.id).limit(1);
  if (!admin) throw new Error("Fant ingen admin-bruker. Kjør migreringene først.");
  const passord = process.env.SEED_PASSORD ?? randomBytes(12).toString("base64url");
  const [kompis] = await db
    .insert(appUser)
    .values({ epost: "kompis@eksempel.no", navn: "Kompis (test)", passordHash: await bcrypt.hash(passord, 12) })
    .returning();

  let antallEntries = 0;
  for (const [i, b] of biler.entries()) {
    const [v] = await db
      .insert(vehicle)
      .values({ ...b.bil, avslutning: b.bil.salgsdato ? (b.bil.avslutning ?? "solgt") : null })
      .returning({ id: vehicle.id });
    const vehicleId = v!.id;
    // Siste bil i lista tilhører testbrukeren, resten admin
    await db.insert(vehicleMember).values({ vehicleId, userId: i === biler.length - 1 ? kompis!.id : admin.id, rolle: "eier" });

    if (b.bil.kjopsdato && b.bil.startKm != null) {
      await db.insert(odometerReading).values({ vehicleId, dato: b.bil.kjopsdato, km: b.bil.startKm, kilde: "manuell" });
    }
    if (b.bil.salgsdato && b.bil.sluttKm != null) {
      await db.insert(odometerReading).values({ vehicleId, dato: b.bil.salgsdato, km: b.bil.sluttKm, kilde: "manuell" });
    }
    for (const [dato, km] of b.avlesninger ?? []) {
      await db.insert(odometerReading).values({ vehicleId, dato, km, kilde: "manuell" });
    }

    for (const [dato, km, kategori, belopKr, verksted, notat, presisjon, kilde] of b.entries) {
      await opprettOppforing(db, { vehicleId, dato, km, kategori, belop: kr(belopKr), verksted, notat, datoPresisjon: presisjon ?? "dag", kilde: kilde ?? null });
      antallEntries++;
    }

    for (const [dato, verdiKr, kilde] of b.verdi ?? []) {
      await db.insert(valuation).values({ vehicleId, dato, estimertVerdi: kr(verdiKr), kilde });
    }
    for (const p of b.paaminnelser ?? []) {
      await db.insert(reminder).values({ ...p, vehicleId });
    }
  }

  console.log(`Seed ferdig: ${biler.length} biler, ${antallEntries} oppføringer. Testbruker: kompis@eksempel.no, passord ${passord} (1 bil).`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
