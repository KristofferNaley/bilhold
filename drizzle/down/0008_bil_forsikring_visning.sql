-- Reverserer 0008. Mister forsikringsfelt, kallenavn, farge og SVV-opphav (ikke bilens øvrige data).
ALTER TABLE "vehicle" DROP COLUMN "kallenavn", DROP COLUMN "farge", DROP COLUMN "er_aktiv_bil",
  DROP COLUMN "forsikringsselskap", DROP COLUMN "forsikringspremie", DROP COLUMN "forsikring_km_grense",
  DROP COLUMN "forsikring_egenandel", DROP COLUMN "forsikring_fornyelse", DROP COLUMN "forsikring_betaling", DROP COLUMN "felt_kilder";
DROP TYPE "betalingsfrekvens";
