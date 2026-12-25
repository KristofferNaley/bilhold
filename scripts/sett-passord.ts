/**
 * Gjenoppretting: setter nytt passord for en bruker og logger ut alle sesjonene.
 *   docker compose exec app npx tsx scripts/sett-passord.ts <epost> '<nytt passord>'
 * Uten argumenter listes brukerne.
 */
import bcrypt from "bcryptjs";
import { Pool } from "pg";

const [epost, passord] = process.argv.slice(2);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  if (!epost) {
    const r = await pool.query("select id, epost, navn, er_admin, aktiv from app_user order by id");
    console.table(r.rows);
    console.log("Bruk: npx tsx scripts/sett-passord.ts <epost> '<nytt passord>'");
  } else {
    if (!passord || passord.length < 10) throw new Error("Passordet må være minst 10 tegn.");
    const hash = await bcrypt.hash(passord, 12);
    const r = await pool.query(
      "update app_user set passord_hash = $1, session_versjon = session_versjon + 1, aktiv = true where epost = $2 returning id",
      [hash, epost.trim().toLowerCase()],
    );
    console.log(r.rowCount ? `Passord satt for ${epost}.` : `Fant ingen bruker med e-post ${epost}.`);
  }
} finally {
  await pool.end();
}
