-- Angrer 0020. NB: avgiften på avtalene går tapt. Oppføringer som er laget beholdes, og faste kostnader for forsikring løper videre.
DELETE FROM "gjentakende_post" WHERE "forsikringsavtale_id" IS NOT NULL AND "kategori" = 'aarsavgift';
ALTER TABLE "forsikringsavtale" DROP COLUMN "tfa_i_premien";
ALTER TABLE "forsikringsavtale" DROP COLUMN "tfa_frekvens";
ALTER TABLE "forsikringsavtale" DROP COLUMN "tfa_belop";
