ALTER TABLE "forsikringsavtale" ADD COLUMN "tfa_belop" integer;--> statement-breakpoint
ALTER TABLE "forsikringsavtale" ADD COLUMN "tfa_frekvens" "betalingsfrekvens";--> statement-breakpoint
ALTER TABLE "forsikringsavtale" ADD COLUMN "tfa_i_premien" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- Fast kostnad fra en forsikringsavtale startet før først ved neste fornyelse, så avtaler som var i gang ble aldri ført.
-- Kostnaden skal følge avtalen. Biler der forsikring er ført for hånd i avtaleperioden, røres ikke, så ingenting telles to ganger.
UPDATE "gjentakende_post" p SET "start_dato" = a."fra_dato", "aktiv" = p."aktiv" OR coalesce(p."slutt_dato" < p."start_dato", false)
FROM "forsikringsavtale" a
WHERE a."id" = p."forsikringsavtale_id" AND p."generert_til" IS NULL AND a."fra_dato" < p."start_dato"
  AND NOT EXISTS (SELECT 1 FROM "entry" e WHERE e."vehicle_id" = a."vehicle_id" AND e."kategori" = 'forsikring' AND e."gjentakende_post_id" IS NULL AND e."dato" >= date_trunc('year', a."fra_dato"));--> statement-breakpoint
-- Avtaler med kjent premie og betaling, men uten fast kostnad, får en.
INSERT INTO "gjentakende_post" ("vehicle_id", "kategori", "beskrivelse", "belop", "frekvens", "start_dato", "slutt_dato", "er_forsikring", "forsikringsavtale_id")
SELECT a."vehicle_id", 'forsikring', concat_ws(' ', 'Forsikring', a."selskap"),
  round(a."premie" / (CASE a."betaling" WHEN 'maanedlig' THEN 12.0 WHEN 'kvartalsvis' THEN 4.0 ELSE 1.0 END)), a."betaling", a."fra_dato", least(a."til_dato", v."salgsdato"), true, a."id"
FROM "forsikringsavtale" a JOIN "vehicle" v ON v."id" = a."vehicle_id"
WHERE a."premie" > 0 AND a."betaling" IS NOT NULL AND a."fra_dato" IS NOT NULL AND (v."salgsdato" IS NULL OR v."salgsdato" >= a."fra_dato")
  AND NOT EXISTS (SELECT 1 FROM "gjentakende_post" p WHERE p."forsikringsavtale_id" = a."id")
  AND NOT EXISTS (SELECT 1 FROM "entry" e WHERE e."vehicle_id" = a."vehicle_id" AND e."kategori" = 'forsikring' AND e."gjentakende_post_id" IS NULL AND e."dato" >= date_trunc('year', a."fra_dato"));
