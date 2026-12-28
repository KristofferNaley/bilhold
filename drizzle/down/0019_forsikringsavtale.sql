-- Angrer 0019. NB: bare gjeldende avtale flyttes tilbake til bilen; tidligere og kommende avtaler går tapt.
ALTER TABLE "vehicle" ADD COLUMN "forsikringsselskap" text;
ALTER TABLE "vehicle" ADD COLUMN "forsikringspremie" integer;
ALTER TABLE "vehicle" ADD COLUMN "forsikring_km_grense" integer;
ALTER TABLE "vehicle" ADD COLUMN "forsikring_start_km" integer;
ALTER TABLE "vehicle" ADD COLUMN "forsikring_egenandel" integer;
ALTER TABLE "vehicle" ADD COLUMN "forsikring_fornyelse" date;
ALTER TABLE "vehicle" ADD COLUMN "forsikring_betaling" "betalingsfrekvens";
UPDATE "vehicle" v SET
  "forsikringsselskap" = a."selskap", "forsikringspremie" = a."premie", "forsikring_km_grense" = a."km_grense", "forsikring_start_km" = a."start_km",
  "forsikring_egenandel" = a."egenandel", "forsikring_fornyelse" = a."fornyelse", "forsikring_betaling" = a."betaling"
FROM "forsikringsavtale" a
WHERE a."vehicle_id" = v."id" AND (a."fra_dato" IS NULL OR a."fra_dato" <= current_date) AND (a."til_dato" IS NULL OR a."til_dato" >= current_date);
ALTER TABLE "gjentakende_post" DROP COLUMN "forsikringsavtale_id";
DROP TABLE "forsikringsavtale";
