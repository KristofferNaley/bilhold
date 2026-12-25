CREATE TYPE "public"."kategori" AS ENUM('service', 'reparasjon', 'dekk', 'eu_kontroll', 'forsikring', 'aarsavgift', 'drivstoff', 'parkering_bompenger', 'tilbehor', 'annet');--> statement-breakpoint
CREATE TYPE "public"."odometer_kilde" AS ENUM('manuell', 'oppforing');--> statement-breakpoint
CREATE TYPE "public"."vedlegg_type" AS ENUM('bilde', 'pdf');--> statement-breakpoint
CREATE TABLE "attachment" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"entry_id" integer,
	"filsti" text NOT NULL,
	"thumb_filsti" text,
	"type" "vedlegg_type" NOT NULL,
	"mime" text NOT NULL,
	"storrelse" integer NOT NULL,
	"originalnavn" text NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entry" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"dato" date NOT NULL,
	"km" integer,
	"kategori" "kategori" NOT NULL,
	"belop" integer NOT NULL,
	"verksted" text,
	"notat" text,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "odometer_reading" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"entry_id" integer,
	"dato" date NOT NULL,
	"km" integer NOT NULL,
	"kilde" "odometer_kilde" NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reminder" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"type" text NOT NULL,
	"intervall_km" integer,
	"intervall_mnd" integer,
	"sist_utfort_dato" date,
	"sist_utfort_km" integer,
	"aktiv" boolean DEFAULT true NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "valuation" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"dato" date NOT NULL,
	"estimert_verdi" integer NOT NULL,
	"kilde" text,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle" (
	"id" serial PRIMARY KEY NOT NULL,
	"regnr" text NOT NULL,
	"understellsnummer" text,
	"merke" text NOT NULL,
	"modell" text NOT NULL,
	"aarsmodell" integer,
	"drivstofftype" text,
	"kjopsdato" date NOT NULL,
	"kjopspris" integer NOT NULL,
	"start_km" integer NOT NULL,
	"salgsdato" date,
	"salgspris" integer,
	"slutt_km" integer,
	"notat" text,
	"hovedbilde_id" integer,
	"svv_snapshot" jsonb,
	"svv_hentet" timestamp with time zone,
	"eu_frist" date,
	"eu_sist_godkjent" date,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL,
	"oppdatert" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_entry_id_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entry"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entry" ADD CONSTRAINT "entry_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "odometer_reading" ADD CONSTRAINT "odometer_reading_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "odometer_reading" ADD CONSTRAINT "odometer_reading_entry_id_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entry"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder" ADD CONSTRAINT "reminder_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "valuation" ADD CONSTRAINT "valuation_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle" ADD CONSTRAINT "vehicle_hovedbilde_id_attachment_id_fk" FOREIGN KEY ("hovedbilde_id") REFERENCES "public"."attachment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachment_vehicle_idx" ON "attachment" USING btree ("vehicle_id");--> statement-breakpoint
CREATE INDEX "attachment_entry_idx" ON "attachment" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "entry_vehicle_dato_idx" ON "entry" USING btree ("vehicle_id","dato");--> statement-breakpoint
CREATE INDEX "odometer_vehicle_idx" ON "odometer_reading" USING btree ("vehicle_id","km");--> statement-breakpoint
CREATE UNIQUE INDEX "odometer_entry_uq" ON "odometer_reading" USING btree ("entry_id") WHERE "odometer_reading"."entry_id" is not null;--> statement-breakpoint
CREATE INDEX "reminder_vehicle_idx" ON "reminder" USING btree ("vehicle_id");--> statement-breakpoint
CREATE INDEX "valuation_vehicle_dato_idx" ON "valuation" USING btree ("vehicle_id","dato");--> statement-breakpoint
CREATE INDEX "vehicle_regnr_idx" ON "vehicle" USING btree ("regnr");