CREATE TABLE "push_abonnement" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"endepunkt" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_abonnement_endepunkt_unique" UNIQUE("endepunkt")
);
--> statement-breakpoint
ALTER TABLE "app_user" ADD COLUMN "km_varsel_maaned" text;--> statement-breakpoint
ALTER TABLE "push_abonnement" ADD CONSTRAINT "push_abonnement_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "push_abonnement_user_idx" ON "push_abonnement" USING btree ("user_id");