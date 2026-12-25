CREATE TABLE "hendelse" (
	"id" serial PRIMARY KEY NOT NULL,
	"tid" timestamp with time zone DEFAULT now() NOT NULL,
	"type" text NOT NULL,
	"bruker_id" integer,
	"ok" boolean DEFAULT true NOT NULL,
	"detalj" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hendelse" ADD CONSTRAINT "hendelse_bruker_id_app_user_id_fk" FOREIGN KEY ("bruker_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hendelse_tid_idx" ON "hendelse" USING btree ("tid");