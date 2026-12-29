-- Angrer 0023. NB: varsler må slås på igjen på hver enhet.
DROP TABLE "push_abonnement";
ALTER TABLE "app_user" DROP COLUMN "km_varsel_maaned";
DELETE FROM "innstilling" WHERE "nokkel" = 'vapid';
