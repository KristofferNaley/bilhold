-- Fyll SVV-registreringsstatus og avregistreringsdato fra allerede lagrede SVV-svar
UPDATE "vehicle"
SET "svv_status" = "svv_snapshot"->'kjoretoydataListe'->0->'registrering'->'registreringsstatus'->>'kodeBeskrivelse',
    "svv_avregistrert" = NULLIF(LEFT("svv_snapshot"->'kjoretoydataListe'->0->'registrering'->>'avregistrertSidenDato', 10), '')::date
WHERE "svv_snapshot" IS NOT NULL AND "svv_status" IS NULL;
