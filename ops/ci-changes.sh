#!/usr/bin/env bash
set -euo pipefail

base=${1:-}
paths=$(mktemp)
trap 'rm -f -- "$paths"' EXIT
# Compare the tested tree, including the synthetic merge commit for a PR.
# Treat renames as delete/add so moving a deployment input still triggers checks.
if [[ ! $base =~ ^[0-9a-f]{40}$ ]] || ! git diff --no-renames --name-only -z "$base" HEAD -- > "$paths"; then
  echo full
  exit
fi

# Recognize existing application and documentation paths. Everything else gets integration.
checks=docs
while IFS= read -r -d '' path; do
  case "/${path,,}/" in
    */.env/*|*/.env.*/*|*/.data*/*)
      echo full
      exit
      ;;
  esac
  case "$path" in
    docs/API.md|docs/openapi.yaml)
      checks=fast
      ;;
    AGENTS.md|CHANGELOG.md|LICENSE|README.md|docs/*.md|docs/*.png|docs/*.svg|docs/*.jpg|docs/*.webp|design/*.svg)
      ;;
    backend/cmd/homescore/main.go|backend/cmd/homescore/maintenance.go|\
    backend/internal/database/*|backend/internal/maintenance/*|backend/internal/updater/*|\
    frontend/src/features/settings/Maintenance.tsx|frontend/src/features/settings/Updates.tsx)
      echo full
      exit
      ;;
    backend/cmd/homescore/*_test.go|\
    backend/internal/auth/*.go|backend/internal/catalog/*.go|backend/internal/completions/*.go|\
    backend/internal/expenses/*.go|backend/internal/mailer/*.go|backend/internal/money/*.go|\
    backend/internal/recommendations/*.go|backend/internal/reminders/*.go|backend/internal/scoring/*.go|\
    backend/internal/tasks/*.go|backend/internal/web/*.go|\
    frontend/src/*.css|frontend/src/*.json|frontend/src/*.ts|frontend/src/*.tsx)
      checks=fast
      ;;
    *)
      echo full
      exit
      ;;
  esac
done < "$paths"
echo "$checks"
