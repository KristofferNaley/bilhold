#!/bin/sh
# Kjører alle tester, også databasetestene, mot en Postgres som slettes etterpå.
set -eu
cd "$(dirname "$0")/.."
n=bilhold-test-$$
trap 'docker rm -f $n-db >/dev/null 2>&1 || true; docker network rm $n >/dev/null 2>&1 || true' EXIT
docker network create --internal $n >/dev/null
docker run -d --name $n-db --network $n -e POSTGRES_PASSWORD=test postgres:18-alpine >/dev/null
until docker exec $n-db pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do sleep 1; done
url=postgres://postgres:test@$n-db:5432/postgres
docker run --rm --network $n -v "$PWD":/app -w /app \
  -e DATABASE_URL=$url -e TEST_DATABASE_URL=$url -e APP_SECRET=bare-for-tester-bare-for-tester-bare-for-tester \
  node:22-alpine sh -c 'node_modules/.bin/tsx src/db/migrate.ts && node_modules/.bin/vitest run --no-cache --no-file-parallelism "$@"' sh "$@"
