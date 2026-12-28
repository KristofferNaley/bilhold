CREATE TABLE "forsikringsavtale" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"selskap" text,
	"fra_dato" date,
	"til_dato" date,
	"start_km" integer,
	"slutt_km" integer,
	"premie" integer,
	"km_grense" integer,
	"egenandel" integer,
	"fornyelse" date,
	"betaling" "betalingsfrekvens",
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gjentakende_post" ADD COLUMN "forsikringsavtale_id" integer;--> statement-breakpoint
ALTER TABLE "forsikringsavtale" ADD CONSTRAINT "forsikringsavtale_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "forsikringsavtale_vehicle_idx" ON "forsikringsavtale" USING btree ("vehicle_id","fra_dato");--> statement-breakpoint
ALTER TABLE "gjentakende_post" ADD CONSTRAINT "gjentakende_post_forsikringsavtale_id_forsikringsavtale_id_fk" FOREIGN KEY ("forsikringsavtale_id") REFERENCES "public"."forsikringsavtale"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Avtalen som ligger på bilen blir første rad i historikken. Startdatoen er fornyelsen minus ett år, samme periode som km-grensen er regnet mot til nå.
INSERT INTO "forsikringsavtale" ("vehicle_id", "selskap", "fra_dato", "start_km", "premie", "km_grense", "egenandel", "fornyelse", "betaling")
SELECT "id", "forsikringsselskap",
  CASE WHEN "forsikring_fornyelse" - interval '1 year' <= current_date THEN ("forsikring_fornyelse" - interval '1 year')::date END,
  "forsikring_start_km", "forsikringspremie", "forsikring_km_grense", "forsikring_egenandel", "forsikring_fornyelse", "forsikring_betaling"
FROM "vehicle"
WHERE num_nonnulls("forsikringsselskap", "forsikringspremie", "forsikring_km_grense", "forsikring_start_km", "forsikring_egenandel", "forsikring_fornyelse", "forsikring_betaling") > 0;--> statement-breakpoint
UPDATE "gjentakende_post" p SET "forsikringsavtale_id" = a."id" FROM "forsikringsavtale" a WHERE a."vehicle_id" = p."vehicle_id" AND p."er_forsikring";--> statement-breakpoint
ALTER TABLE "vehicle" DROP COLUMN "forsikringsselskap";--> statement-breakpoint
ALTER TABLE "vehicle" DROP COLUMN "forsikringspremie";--> statement-breakpoint
ALTER TABLE "vehicle" DROP COLUMN "forsikring_km_grense";--> statement-breakpoint
ALTER TABLE "vehicle" DROP COLUMN "forsikring_start_km";--> statement-breakpoint
ALTER TABLE "vehicle" DROP COLUMN "forsikring_egenandel";--> statement-breakpoint
ALTER TABLE "vehicle" DROP COLUMN "forsikring_fornyelse";--> statement-breakpoint
ALTER TABLE "vehicle" DROP COLUMN "forsikring_betaling";