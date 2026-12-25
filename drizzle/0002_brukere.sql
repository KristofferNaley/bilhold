CREATE TYPE "public"."bil_rolle" AS ENUM('eier', 'redigerer', 'leser');--> statement-breakpoint
CREATE TABLE "app_user" (
	"id" serial PRIMARY KEY NOT NULL,
	"epost" text NOT NULL,
	"navn" text NOT NULL,
	"passord_hash" text,
	"er_admin" boolean DEFAULT false NOT NULL,
	"aktiv" boolean DEFAULT true NOT NULL,
	"session_versjon" integer DEFAULT 1 NOT NULL,
	"sist_innlogget" timestamp with time zone,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_user_epost_unique" UNIQUE("epost")
);
--> statement-breakpoint
CREATE TABLE "invitasjon" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"notat" text,
	"opprettet_av" integer NOT NULL,
	"utloper" timestamp with time zone NOT NULL,
	"brukt_av" integer,
	"brukt_tidspunkt" timestamp with time zone,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitasjon_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "vehicle_member" (
	"vehicle_id" integer NOT NULL,
	"user_id" integer NOT NULL,
	"rolle" "bil_rolle" NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_member_vehicle_id_user_id_pk" PRIMARY KEY("vehicle_id","user_id")
);
--> statement-breakpoint
-- Første bruker: "admin". Passord fylles fra ADMIN_PASSWORD_HASH ved oppstart (src/db/migrate.ts).
INSERT INTO "app_user" ("epost", "navn", "er_admin") VALUES ('admin', 'Administrator', true);--> statement-breakpoint
-- Eksisterende biler tilhører admin
INSERT INTO "vehicle_member" ("vehicle_id", "user_id", "rolle")
  SELECT v."id", (SELECT "id" FROM "app_user" WHERE "epost" = 'admin'), 'eier' FROM "vehicle" v;--> statement-breakpoint
-- Eksisterende MCP-tilkoblinger tilhører admin (legg til nullable, fyll, gjør påkrevd)
ALTER TABLE "oauth_code" ADD COLUMN "user_id" integer;--> statement-breakpoint
ALTER TABLE "oauth_token" ADD COLUMN "user_id" integer;--> statement-breakpoint
UPDATE "oauth_code" SET "user_id" = (SELECT "id" FROM "app_user" WHERE "epost" = 'admin');--> statement-breakpoint
UPDATE "oauth_token" SET "user_id" = (SELECT "id" FROM "app_user" WHERE "epost" = 'admin');--> statement-breakpoint
ALTER TABLE "oauth_code" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_token" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invitasjon" ADD CONSTRAINT "invitasjon_opprettet_av_app_user_id_fk" FOREIGN KEY ("opprettet_av") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitasjon" ADD CONSTRAINT "invitasjon_brukt_av_app_user_id_fk" FOREIGN KEY ("brukt_av") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_member" ADD CONSTRAINT "vehicle_member_vehicle_id_vehicle_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_member" ADD CONSTRAINT "vehicle_member_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_member_user_idx" ON "vehicle_member" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "oauth_code" ADD CONSTRAINT "oauth_code_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_token" ADD CONSTRAINT "oauth_token_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;