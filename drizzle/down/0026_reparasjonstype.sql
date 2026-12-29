-- Angrer 0026. NB: registrerte reparasjonstyper går tapt, oppføringene beholdes.
ALTER TABLE "entry" DROP COLUMN "reparasjonstype";
DROP TYPE "public"."reparasjonstype";
