import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import { krypter } from "../lib/hemmelighet";
import { OPPSETT_NOKKEL, hashOppsettskode, lagOppsettskode } from "../lib/oppsettskode";
import { SVV_NOKKEL, gyldigNokkelformat } from "../lib/svv/nokkelformat";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL er ikke satt");
  process.exit(1);
}

const pool = new Pool({ connectionString: url, max: 1 });
try {
  const db = drizzle({ client: pool });
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrasjoner kjørt");

  // Oppgradering: SVV-nøkkelen flyttes fra .env til databasen. Finnes den der, gjelder databasen.
  const svv = process.env.SVV_API_KEY?.trim();
  if (svv && !gyldigNokkelformat(svv)) {
    console.warn("SVV_API_KEY har ugyldig format og ble ikke importert.");
  } else if (svv) {
    const ny = await db.execute(
      sql`insert into innstilling (nokkel, verdi) values (${SVV_NOKKEL}, ${krypter(svv)}) on conflict (nokkel) do nothing returning nokkel`,
    );
    if (ny.rows.length > 0) console.log("SVV-nøkkelen er importert fra .env. Du kan fjerne SVV_API_KEY derfra.");
  }

  // Førstegangsoppsett: så lenge ingen har passord, lages det en ny engangskode ved hver oppstart
  const r = await db.execute(sql`select 1 from app_user where passord_hash is not null limit 1`);
  if (r.rows.length === 0) {
    const kode = lagOppsettskode();
    const hash = hashOppsettskode(kode);
    await db.execute(
      sql`insert into innstilling (nokkel, verdi) values (${OPPSETT_NOKKEL}, ${hash}) on conflict (nokkel) do update set verdi = ${hash}, oppdatert = now()`,
    );
    console.log(`\n  Førstegangsoppsett: åpne appen i nettleseren og bruk engangskoden\n\n      ${kode}\n`);
  }
} finally {
  await pool.end();
}
