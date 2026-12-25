CREATE TABLE "innstilling" (
	"nokkel" text PRIMARY KEY NOT NULL,
	"verdi" text NOT NULL,
	"oppdatert" timestamp with time zone DEFAULT now() NOT NULL
);
