CREATE TYPE "public"."avslutning" AS ENUM('solgt', 'vraket');--> statement-breakpoint
CREATE TYPE "public"."dato_presisjon" AS ENUM('dag', 'maaned', 'aar', 'eierperiode');--> statement-breakpoint
CREATE TYPE "public"."dokumenttype" AS ENUM('kjopekontrakt', 'salgskontrakt', 'vognkort', 'kontrollseddel', 'tilstandsrapport', 'servicehefte', 'faktura', 'kvittering', 'forsikring', 'annet');--> statement-breakpoint
CREATE TABLE "opplastingslenke" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"user_id" integer NOT NULL,
	"vehicle_id" integer NOT NULL,
	"entry_id" integer,
	"dokumenttype" "dokumenttype",
	"utloper" timestamp with time zone NOT NULL,
	"antall_filer" integer DEFAULT 0 NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opplastingslenke_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "slettet_oppforing" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"entry_id" integer NOT NULL,
	"data" jsonb NOT NULL,
	"vedlegg_ider" jsonb NOT NULL,
	"slettet_av" integer,
	"slettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vehicle" ALTER COLUMN "kjopsdato" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle" ALTER COLUMN "kjopspris" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle" ALTER COLUMN "start_km" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "dokumenttype" "dokumenttype";--> statement-breakpoint
ALTER TABLE "entry" ADD COLUMN "dato_presisjon" "dato_presisjon" DEFAULT 'dag' NOT NULL;--> statement-breakpoint
ALTER TABLE "entry" ADD COLUMN "kilde" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "start_km_anslag" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "avslutning" "avslutning";--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "slutt_km_anslag" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "selger" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "kjoper" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "bruktimportert" boolean;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "tilbehor" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "serviceavtale" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "tidligere_skader" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "svv_status" text;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "svv_avregistrert" date;--> statement-breakpoint
ALTER TABLE "opplastingslenke" ADD CONSTRAINT "opplastingslenke_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opplastingslenke" ADD CONSTRAINT "opplastingslenke_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opplastingslenke" ADD CONSTRAINT "opplastingslenke_entry_id_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entry"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slettet_oppforing" ADD CONSTRAINT "slettet_oppforing_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slettet_oppforing" ADD CONSTRAINT "slettet_oppforing_slettet_av_app_user_id_fk" FOREIGN KEY ("slettet_av") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "slettet_oppforing_vehicle_idx" ON "slettet_oppforing" USING btree ("vehicle_id");--> statement-breakpoint
UPDATE "vehicle" SET "avslutning" = 'solgt' WHERE "salgsdato" IS NOT NULL;
