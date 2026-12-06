#!/usr/bin/env bash
set -euo pipefail

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT

# Candidate: the exact source under test, with clean migrations.
git ls-files -z -- Dockerfile .dockerignore backend frontend | tar --null -T - -cf - | tar -xf - -C "$tmp"
docker buildx build --load --build-arg HOMESCORE_VERSION=v0.2.0 --build-arg HOMESCORE_COMMIT=4444444444444444444444444444444444444444 -t homescore-test:candidate "$tmp"

# Append the fixtures after the real schema so a previous image's backup is
# still a strict prefix of the next image's migrations during rollback.
export LC_ALL=C
migration_dir="$tmp/backend/internal/database/migrations"
migrations=("$migration_dir"/*.sql)
last_migration=${migrations[-1]##*/}
prefix=${last_migration%%_*}
[[ $prefix =~ ^[0-9]{3}$ && 10#$prefix -le 997 ]]
printf -v good_migration '%03d_updater_fixture.sql' "$((10#$prefix + 1))"
printf -v bad_migration '%03d_rollback_fixture.sql' "$((10#$prefix + 2))"
docker buildx build --load --build-arg HOMESCORE_VERSION=v9.0.1 --build-arg HOMESCORE_COMMIT=1111111111111111111111111111111111111111 -t homescore-test:old "$tmp"
cat > "$migration_dir/$good_migration" <<'SQL'
CREATE TABLE updater_probe (value TEXT NOT NULL);
INSERT INTO updater_probe VALUES ('migration executed');
SQL
docker buildx build --load --build-arg HOMESCORE_VERSION=v9.0.2 --build-arg HOMESCORE_COMMIT=2222222222222222222222222222222222222222 -t homescore-test:good "$tmp"
cat > "$migration_dir/$bad_migration" <<'SQL'
UPDATE households SET name = 'failed migration';
SQL
docker buildx build --load --build-arg HOMESCORE_VERSION=v9.0.3 --build-arg HOMESCORE_COMMIT=bad-health-fixture -t homescore-test:bad "$tmp"

# Real historical revisions for the upgrade-compatibility test.
for rev in 9ad38f1467ce2d27cd3c868e17730164678d41d0:real-legacy 0fde0a5c48c6593886f0b29624c7df63bff75927:real-pre-mail 34ee10cc218ec949e3e3e54938f4b1f040d0a685:real-v032; do
  sha=${rev%%:*}
  tag=${rev##*:}
  mkdir "$tmp/$tag"
  git archive "$sha" | tar -x -C "$tmp/$tag"
  docker buildx build --load -t "homescore-test:$tag" "$tmp/$tag"
done

cd backend
HOMESCORE_COMPOSE_TEST=1 go test -count=1 -exec 'sudo --preserve-env=HOMESCORE_COMPOSE_TEST' ./internal/updater -run '^TestCompose' -v
