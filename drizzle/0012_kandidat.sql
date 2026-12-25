CREATE TYPE "public"."forbruk_enhet" AS ENUM('kwh_per_100km', 'l_per_mil');--> statement-breakpoint
CREATE TABLE "kandidat" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"navn" text NOT NULL,
	"pris" integer NOT NULL,
	"forsikring_per_aar" integer,
	"verditap_per_aar" integer,
	"forbruk" numeric(6, 2),
	"forbruk_enhet" "forbruk_enhet",
	"energipris" numeric(8, 2),
	"notat" text,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "kandidat" ADD CONSTRAINT "kandidat_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;