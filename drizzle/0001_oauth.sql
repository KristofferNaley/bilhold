CREATE TABLE "oauth_client" (
	"id" text PRIMARY KEY NOT NULL,
	"navn" text NOT NULL,
	"redirect_uris" jsonb NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_code" (
	"kode_hash" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_challenge" text NOT NULL,
	"utloper" timestamp with time zone NOT NULL,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_token" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"access_hash" text NOT NULL,
	"access_utloper" timestamp with time zone NOT NULL,
	"refresh_hash" text NOT NULL,
	"refresh_utloper" timestamp with time zone NOT NULL,
	"sist_brukt" timestamp with time zone,
	"opprettet" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "oauth_code" ADD CONSTRAINT "oauth_code_client_id_oauth_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_token" ADD CONSTRAINT "oauth_token_client_id_oauth_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_token_access_uq" ON "oauth_token" USING btree ("access_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_token_refresh_uq" ON "oauth_token" USING btree ("refresh_hash");