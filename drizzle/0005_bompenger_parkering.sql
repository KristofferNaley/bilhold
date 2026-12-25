-- Del «parkering_bompenger» i «bompenger» og «parkering».
-- Postgres kan ikke fjerne enum-verdier, så typen lages på nytt.
-- Rader med tekst som tyder på parkering (notat/verksted) blir «parkering», resten «bompenger».
DO $$
DECLARE n_total integer; n_park integer;
BEGIN
  SELECT count(*), count(*) FILTER (WHERE lower(coalesce("notat", '') || ' ' || coalesce("verksted", '')) ~ '(park|p-hus|p-plass|easypark|apcoa|q-park|europark)')
    INTO n_total, n_park FROM "entry" WHERE "kategori"::text = 'parkering_bompenger';
  RAISE NOTICE 'parkering_bompenger: % rader, % blir parkering, % blir bompenger', n_total, n_park, n_total - n_park;
END $$;--> statement-breakpoint
ALTER TYPE "public"."kategori" RENAME TO "kategori_gammel";--> statement-breakpoint
CREATE TYPE "public"."kategori" AS ENUM('service', 'reparasjon', 'dekk', 'eu_kontroll', 'forsikring', 'aarsavgift', 'drivstoff', 'bompenger', 'parkering', 'tilbehor', 'annet');--> statement-breakpoint
ALTER TABLE "entry" ALTER COLUMN "kategori" TYPE "public"."kategori" USING (
  CASE
    WHEN "kategori"::text <> 'parkering_bompenger' THEN "kategori"::text
    WHEN lower(coalesce("notat", '') || ' ' || coalesce("verksted", '')) ~ '(park|p-hus|p-plass|easypark|apcoa|q-park|europark)' THEN 'parkering'
    ELSE 'bompenger'
  END
)::"public"."kategori";--> statement-breakpoint
DROP TYPE "public"."kategori_gammel";--> statement-breakpoint
UPDATE "slettet_oppforing"
SET "data" = jsonb_set("data", '{kategori}', to_jsonb(
  CASE WHEN lower(coalesce("data"->>'notat', '') || ' ' || coalesce("data"->>'verksted', '')) ~ '(park|p-hus|p-plass|easypark|apcoa|q-park|europark)' THEN 'parkering' ELSE 'bompenger' END
))
WHERE "data"->>'kategori' = 'parkering_bompenger';
