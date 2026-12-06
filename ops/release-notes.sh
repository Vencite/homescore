#!/usr/bin/env bash
set -euo pipefail

version="${1:?release version required}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
notes=$(awk -v heading="## $version" '
  /^## / { if (section) exit; section = ($0 == heading); next }
  section { print }
' "$root/CHANGELOG.md")
if ! grep -Eq '^[[:space:]]*[[:alnum:]]' <<< "$notes" ||
   ! grep -Eq "^\[Full comparison\]\(https://github.com/Vencite/homescore/compare/v[0-9.]+\.\.\.$version\)$" <<< "$notes"; then
  echo "Missing, empty or incomplete changelog section for $version" >&2
  exit 1
fi
printf '%s\n' "$notes"
