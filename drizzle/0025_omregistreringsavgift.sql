ALTER TABLE "vehicle" ADD COLUMN "omregistreringsavgift" integer;--> statement-breakpoint
ALTER TABLE "vehicle" ADD COLUMN "omregistrering_fort_som_utgift" boolean DEFAULT false NOT NULL;