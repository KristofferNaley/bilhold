-- Angrer 0016. NB: dato/km/leverandør/navn på dokumenter går tapt, km-avlesninger fra dokumenter fjernes,
-- og dokumenter av type service/reparasjon blir «annet».
DELETE FROM "odometer_reading" WHERE "kilde" = 'dokument';
ALTER TABLE "odometer_reading" DROP COLUMN "attachment_id";
ALTER TABLE "attachment" DROP COLUMN "tittel", DROP COLUMN "dokument_dato", DROP COLUMN "km", DROP COLUMN "leverandor";

ALTER TYPE "odometer_kilde" RENAME TO "odometer_kilde_ny";
CREATE TYPE "odometer_kilde" AS ENUM ('manuell', 'oppforing');
ALTER TABLE "odometer_reading" ALTER COLUMN "kilde" TYPE "odometer_kilde" USING "kilde"::text::"odometer_kilde";
DROP TYPE "odometer_kilde_ny";

UPDATE "attachment" SET "dokumenttype" = 'annet' WHERE "dokumenttype" IN ('service', 'reparasjon');
UPDATE "opplastingslenke" SET "dokumenttype" = 'annet' WHERE "dokumenttype" IN ('service', 'reparasjon');
ALTER TYPE "dokumenttype" RENAME TO "dokumenttype_ny";
CREATE TYPE "dokumenttype" AS ENUM ('kjopekontrakt', 'salgskontrakt', 'vognkort', 'kontrollseddel', 'tilstandsrapport', 'servicehefte', 'faktura', 'kvittering', 'forsikring', 'annet');
ALTER TABLE "attachment" ALTER COLUMN "dokumenttype" TYPE "dokumenttype" USING "dokumenttype"::text::"dokumenttype";
ALTER TABLE "opplastingslenke" ALTER COLUMN "dokumenttype" TYPE "dokumenttype" USING "dokumenttype"::text::"dokumenttype";
DROP TYPE "dokumenttype_ny";
