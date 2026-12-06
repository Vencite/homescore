#!/usr/bin/env bash
set -euo pipefail

classifier=$(realpath "$(dirname "$0")/ci-changes.sh")
repo=$(mktemp -d)
trap 'rm -rf -- "$repo"' EXIT
cd "$repo"
git init -q
git config user.name "CI fixture"
git config user.email "ci@example.invalid"
git commit -qm base --allow-empty
base=$(git rev-parse HEAD)

expect() {
  local expected=$1 actual
  actual=$(bash "$classifier" "${2:-$base}")
  if [[ $actual != "$expected" ]]; then
    printf 'Expected %s, got %s at %s\n' "$expected" "$actual" "$(git log -1 --format=%s)" >&2
    exit 1
  fi
}

change() {
  local path=$1
  mkdir -p -- "$(dirname "$path")"
  printf 'fixture\n' > "$path"
  git add -- "$path"
  git commit -qm "$path"
}

expect full 0000000000000000000000000000000000000000
expect full not-a-sha
change docs/I18N.md
change design/issue-1-test/01-layout.svg
expect docs
change docs/openapi.yaml
expect fast
git reset -q --hard "$base"
change docs/API.md
expect fast
git reset -q --hard "$base"
change frontend/src/App.tsx
change backend/internal/scoring/summary.go
expect fast
app=$(git rev-parse HEAD)
for path in Dockerfile docker-compose.yml .dockerignore .github/workflows/ci.yml ops/install.sh \
  backend/cmd/homescore-updater/main.go backend/internal/updater/protocol.go \
  backend/internal/database/migrations/018_fixture.sql frontend/browser/regression.mjs \
  frontend/src/.env.json 'unknown path'; do
  git reset -q --hard "$app"
  change "$path"
  expect full
done

git reset -q --hard "$app"
change Dockerfile
deployment=$(git rev-parse HEAD)
git mv Dockerfile README.md
git commit -qm 'move deployment file to a docs path'
expect full "$deployment"
change docs/DEVELOPMENT.md
docs=$(git rev-parse HEAD)
expect docs "$(git rev-parse "$docs^")"

# Pull request events compare the base tree with the checked-out merge result.
git reset -q --hard "$app"
git switch -qc fixture-pr
change backend/internal/database/migrations/018_fixture.sql
git switch -q -
change docs/DEVELOPMENT.md
pr_base=$(git rev-parse HEAD)
git merge -q --no-ff fixture-pr -m 'synthetic PR merge'
expect full "$pr_base"
echo 'CI routing fixtures passed.'
