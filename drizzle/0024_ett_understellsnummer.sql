-- Understellsnummeret lå i to kolonner: "understellsnummer" fra SVV (aldri vist) og "vin", skrevet inn for hånd. Nå er det bare "vin".
-- Et nummer brukeren har skrevet, går foran. SVV-verdien ligger uansett i "svv_snapshot".
UPDATE "vehicle"
SET "vin" = upper(trim("understellsnummer")),
    "felt_kilder" = "felt_kilder" || jsonb_build_object('vin', jsonb_build_object(
      'kilde', 'svv',
      'tidspunkt', to_char(COALESCE("svv_hentet", "opprettet") AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
WHERE NULLIF(trim("understellsnummer"), '') IS NOT NULL
  AND (NULLIF(trim("vin"), '') IS NULL OR upper(trim("vin")) = upper(trim("understellsnummer")));--> statement-breakpoint
ALTER TABLE "vehicle" DROP COLUMN "understellsnummer";
