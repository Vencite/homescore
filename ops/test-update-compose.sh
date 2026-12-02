#!/usr/bin/env bash
set -euo pipefail

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
git ls-files -z -- Dockerfile .dockerignore backend frontend | tar --null -T - -cf - | tar -xf - -C "$tmp"
docker build --build-arg HOMESCORE_VERSION=v9.0.1 --build-arg HOMESCORE_COMMIT=1111111111111111111111111111111111111111 -t homescore-test:old "$tmp"
cat > "$tmp/backend/internal/database/migrations/011_updater_fixture.sql" <<'SQL'
CREATE TABLE updater_probe (value TEXT NOT NULL);
INSERT INTO updater_probe VALUES ('migration executed');
SQL
docker build --build-arg HOMESCORE_VERSION=v9.0.2 --build-arg HOMESCORE_COMMIT=2222222222222222222222222222222222222222 -t homescore-test:good "$tmp"
cat > "$tmp/backend/internal/database/migrations/012_rollback_fixture.sql" <<'SQL'
UPDATE households SET name = 'failed migration';
SQL
docker build --build-arg HOMESCORE_VERSION=v9.0.3 --build-arg HOMESCORE_COMMIT=bad-health-fixture -t homescore-test:bad "$tmp"
cd backend
HOMESCORE_COMPOSE_TEST=1 go test -count=1 -exec 'sudo --preserve-env=HOMESCORE_COMPOSE_TEST' ./internal/updater -run '^TestComposeUpdateCycle$' -v
