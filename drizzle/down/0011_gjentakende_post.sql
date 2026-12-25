-- Reverserer 0011. Genererte oppføringer BEHOLDES (bare koblingen fjernes).
DROP INDEX "entry_gjentakende_uq";
ALTER TABLE "entry" DROP COLUMN "gjentakende_post_id", DROP COLUMN "gjentakende_periode";
DROP TABLE "gjentakende_post";
