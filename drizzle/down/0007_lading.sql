-- Reverserer 0007. Mister kWh/pris/sted på lading-oppføringer (beløpet i entry.belop beholdes).
ALTER TABLE "entry" DROP COLUMN "kwh", DROP COLUMN "ore_per_kwh", DROP COLUMN "ladested";
DROP TYPE "ladested";
