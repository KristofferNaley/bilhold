CREATE TYPE "public"."betalingsfrekvens" AS ENUM('maanedlig', 'kvartalsvis', 'aarlig');--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "kallenavn" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "farge" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "er_aktiv_bil" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "forsikringsselskap" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "forsikringspremie" integer;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "forsikring_km_grense" integer;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "forsikring_egenandel" integer;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "forsikring_fornyelse" date;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "forsikring_betaling" "betalingsfrekvens";--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "felt_kilder" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
-- Aktiv bil fylles fra tidligere utledning: per eier den uavsluttede bilen med nyest kjøpsdato. Ingen andre data endres.
UPDATE "vehicle" v SET "er_aktiv_bil" = true
WHERE v."id" IN (
  SELECT DISTINCT ON (m."user_id") v2."id"
  FROM "vehicle_member" m JOIN "vehicle" v2 ON v2."id" = m."vehicle_id"
  WHERE m."rolle" = 'eier' AND v2."salgsdato" IS NULL AND v2."avslutning" IS NULL
  ORDER BY m."user_id", v2."kjopsdato" DESC NULLS LAST, v2."id" DESC
);
