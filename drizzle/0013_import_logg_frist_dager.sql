CREATE TABLE "import_logg" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"kilde" text NOT NULL,
	"dekker_fra" date NOT NULL,
	"dekker_til" date NOT NULL,
	"antall" integer DEFAULT 0 NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_user" ADD COLUMN "frist_dager" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "import_logg" ADD CONSTRAINT "import_logg_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_logg_vehicle_idx" ON "import_logg" USING btree ("vehicle_id","kilde");