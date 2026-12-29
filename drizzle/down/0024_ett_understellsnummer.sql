-- Angrer 0024. SVV-verdien hentes tilbake fra det lagrede svaret. "vin" beholdes.
ALTER TABLE "vehicle" ADD COLUMN "understellsnummer" text;
UPDATE "vehicle"
SET "understellsnummer" = NULLIF(trim("svv_snapshot"->'kjoretoydataListe'->0->'kjoretoyId'->>'understellsnummer'), '');
UPDATE "vehicle" SET "felt_kilder" = "felt_kilder" - 'vin';
