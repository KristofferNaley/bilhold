CREATE TYPE "public"."kostnadstype" AS ENUM('hendelse', 'lopende');--> statement-breakpoint
ALTER TYPE "public"."kategori" ADD VALUE 'lading' BEFORE 'bompenger';--> statement-breakpoint
ALTER TYPE "public"."kategori" ADD VALUE 'garasjeleie' BEFORE 'tilbehor';--> statement-breakpoint
ALTER TYPE "public"."kategori" ADD VALUE 'abonnement' BEFORE 'tilbehor';--> statement-breakpoint
CREATE TABLE "kategori_type" (
	"kode" text PRIMARY KEY NOT NULL,
	"type" "kostnadstype" NOT NULL
);
--> statement-breakpoint
-- Seed: dagens grupper flyttes fra kode til data. Ingen eksisterende oppføringer endres.
INSERT INTO "kategori_type" ("kode", "type") VALUES
  ('service', 'hendelse'), ('reparasjon', 'hendelse'), ('dekk', 'hendelse'), ('eu_kontroll', 'hendelse'),
  ('tilbehor', 'hendelse'), ('annet', 'hendelse'),
  ('forsikring', 'lopende'), ('aarsavgift', 'lopende'), ('drivstoff', 'lopende'), ('lading', 'lopende'),
  ('bompenger', 'lopende'), ('parkering', 'lopende'), ('garasjeleie', 'lopende'), ('abonnement', 'lopende');
