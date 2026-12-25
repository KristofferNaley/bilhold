CREATE TABLE "budsjett" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"aar" integer NOT NULL,
	"type" "kostnadstype",
	"belop" integer NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "budsjett" ADD CONSTRAINT "budsjett_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budsjett_type_uq" ON "budsjett" USING btree ("vehicle_id","aar","type") WHERE "budsjett"."type" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "budsjett_samlet_uq" ON "budsjett" USING btree ("vehicle_id","aar") WHERE "budsjett"."type" is null;