-- Reverserer 0006. Enum-verdiene lading/garasjeleie/abonnement kan ikke fjernes direkte i Postgres;
-- typen bygges på nytt. Feiler (med vilje) hvis noen oppføringer bruker dem: flytt eller slett dem først.
DROP TABLE IF EXISTS "kategori_type";
DROP TYPE IF EXISTS "kostnadstype";
ALTER TYPE "kategori" RENAME TO "kategori_ny";
CREATE TYPE "kategori" AS ENUM('service','reparasjon','dekk','eu_kontroll','forsikring','aarsavgift','drivstoff','bompenger','parkering','tilbehor','annet');
ALTER TABLE "entry" ALTER COLUMN "kategori" TYPE "kategori" USING "kategori"::text::"kategori";
DROP TYPE "kategori_ny";
-- Husk også: DELETE FROM drizzle.__drizzle_migrations der hash for 0006 står, så den kan kjøres på nytt.
