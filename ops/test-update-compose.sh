#!/usr/bin/env bash
set -euo pipefail

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

# Candidate: the exact source under test, with clean migrations.
git ls-files -z -- Dockerfile .dockerignore backend frontend | tar --null -T - -cf - | tar -xf - -C "$tmp"
docker build --build-arg HOMESCORE_VERSION=v0.2.0 --build-arg HOMESCORE_COMMIT=4444444444444444444444444444444444444444 -t homescore-test:candidate "$tmp"

# Synthetic failure-injection cycle (fixture migrations after the real 011).
docker build --build-arg HOMESCORE_VERSION=v9.0.1 --build-arg HOMESCORE_COMMIT=1111111111111111111111111111111111111111 -t homescore-test:old "$tmp"
cat > "$tmp/backend/internal/database/migrations/012_updater_fixture.sql" <<'SQL'
CREATE TABLE updater_probe (value TEXT NOT NULL);
INSERT INTO updater_probe VALUES ('migration executed');
SQL
docker build --build-arg HOMESCORE_VERSION=v9.0.2 --build-arg HOMESCORE_COMMIT=2222222222222222222222222222222222222222 -t homescore-test:good "$tmp"
cat > "$tmp/backend/internal/database/migrations/013_rollback_fixture.sql" <<'SQL'
UPDATE households SET name = 'failed migration';
SQL
docker build --build-arg HOMESCORE_VERSION=v9.0.3 --build-arg HOMESCORE_COMMIT=bad-health-fixture -t homescore-test:bad "$tmp"

# Real historical revisions for the upgrade-compatibility test.
for rev in 9ad38f1467ce2d27cd3c868e17730164678d41d0:real-legacy 0fde0a5c48c6593886f0b29624c7df63bff75927:real-pre-mail; do
  sha=${rev%%:*}
  tag=${rev##*:}
  mkdir "$tmp/$tag"
  git archive "$sha" | tar -x -C "$tmp/$tag"
  docker build -t "homescore-test:$tag" "$tmp/$tag"
done

cd backend
HOMESCORE_COMPOSE_TEST=1 go test -count=1 -exec 'sudo --preserve-env=HOMESCORE_COMPOSE_TEST' ./internal/updater -run '^TestCompose' -v
