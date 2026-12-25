ALTER TYPE "public"."dokumenttype" ADD VALUE 'service' BEFORE 'tilstandsrapport';--> statement-breakpoint
ALTER TYPE "public"."dokumenttype" ADD VALUE 'reparasjon' BEFORE 'tilstandsrapport';--> statement-breakpoint
ALTER TYPE "public"."odometer_kilde" ADD VALUE 'dokument';--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "tittel" text;--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "dokument_dato" date;--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "km" integer;--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "leverandor" text;--> statement-breakpoint
ALTER TABLE "odometer_reading" ADD COLUMN "attachment_id" integer;--> statement-breakpoint
ALTER TABLE "odometer_reading" ADD CONSTRAINT "odometer_reading_attachment_id_attachment_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."attachment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "odometer_attachment_uq" ON "odometer_reading" USING btree ("attachment_id") WHERE "odometer_reading"."attachment_id" is not null;