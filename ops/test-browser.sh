#!/usr/bin/env bash
set -euo pipefail

tmp=$(mktemp -d)
pid=
cleanup() {
  if [[ -n $pid ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
(cd backend && go build -o "$tmp/homescore" ./cmd/homescore)
HOMESCORE_HOST=127.0.0.1 HOMESCORE_PORT=15340 HOMESCORE_DATA_DIR="$tmp/data" \
  HOMESCORE_WEB_DIR="${HOMESCORE_BROWSER_BUILD:-$PWD/frontend/dist}" "$tmp/homescore" > "$tmp/server.log" 2>&1 &
pid=$!
for ((i=0;i<50;i++)); do
  if curl -fsS http://127.0.0.1:15340/api/session >/dev/null 2>&1; then break; fi
  kill -0 "$pid" || { cat "$tmp/server.log"; exit 1; }
  sleep .1
done
node --test frontend/browser/regression.mjs
