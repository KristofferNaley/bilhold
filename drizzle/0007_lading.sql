CREATE TYPE "public"."ladested" AS ENUM('hjemme', 'jobb', 'offentlig');--> statement-breakpoint
ALTER TABLE "entry" ADD COLUMN "kwh" numeric(9, 2);--> statement-breakpoint
ALTER TABLE "entry" ADD COLUMN "ore_per_kwh" numeric(8, 2);--> statement-breakpoint
ALTER TABLE "entry" ADD COLUMN "ladested" "ladested";