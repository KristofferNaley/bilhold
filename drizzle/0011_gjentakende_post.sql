CREATE TABLE "gjentakende_post" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"kategori" "kategori" NOT NULL,
	"beskrivelse" text,
	"belop" integer NOT NULL,
	"frekvens" "betalingsfrekvens" NOT NULL,
	"start_dato" date NOT NULL,
	"slutt_dato" date,
	"aktiv" boolean DEFAULT true NOT NULL,
	"er_forsikring" boolean DEFAULT false NOT NULL,
	"generert_til" date,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "entry" ADD COLUMN "gjentakende_post_id" integer;--> statement-breakpoint
ALTER TABLE "entry" ADD COLUMN "gjentakende_periode" date;--> statement-breakpoint
ALTER TABLE "gjentakende_post" ADD CONSTRAINT "gjentakende_post_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gjentakende_post_vehicle_idx" ON "gjentakende_post" USING btree ("vehicle_id");--> statement-breakpoint
ALTER TABLE "entry" ADD CONSTRAINT "entry_gjentakende_post_id_gjentakende_post_id_fk" FOREIGN KEY ("gjentakende_post_id") REFERENCES "public"."gjentakende_post"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "entry_gjentakende_uq" ON "entry" USING btree ("gjentakende_post_id","gjentakende_periode") WHERE "entry"."gjentakende_post_id" is not null;