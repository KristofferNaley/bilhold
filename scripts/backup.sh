#!/bin/sh
# Backup av database, opplastede filer og .env. Kjøres fra hvor som helst, f.eks. av cron:
#   15 3 * * *  /sti/til/bilhold/scripts/backup.sh
# MAAL og BEHOLD_DAGER kan settes i miljøet. Kopier mappen til en annen maskin.
set -eu
umask 077
cd "$(dirname "$0")/.."
MAAL=${MAAL:-backup}
BEHOLD_DAGER=${BEHOLD_DAGER:-14}
DATO=$(date +%Y%m%d_%H%M%S)
mkdir -p "$MAAL"
trap 'rm -f "$MAAL"/*.delvis' EXIT

docker compose exec -T db pg_dump -U bilhold -Fc bilhold >"$MAAL/db_$DATO.dump.delvis"
docker compose exec -T app tar -C /data/uploads -czf - . >"$MAAL/filer_$DATO.tar.gz.delvis"
cp .env "$MAAL/env_$DATO"
mv "$MAAL/db_$DATO.dump.delvis" "$MAAL/db_$DATO.dump"
mv "$MAAL/filer_$DATO.tar.gz.delvis" "$MAAL/filer_$DATO.tar.gz"

# Melder fra til appen, så tidspunktet vises under Admin → Oversikt
D=$(wc -c <"$MAAL/db_$DATO.dump" | tr -d ' ')
F=$(wc -c <"$MAAL/filer_$DATO.tar.gz" | tr -d ' ')
docker compose exec -T db psql -U bilhold -d bilhold -qc "insert into innstilling (nokkel, verdi) values ('siste_backup', '{\"database\":$D,\"filer\":$F}') on conflict (nokkel) do update set verdi = excluded.verdi, oppdatert = now()"

find "$MAAL" \( -name 'db_*.dump' -o -name 'filer_*.tar.gz' -o -name 'env_*' \) -mtime +"$BEHOLD_DAGER" -delete
echo "Backup lagret i $MAAL ($DATO)"
