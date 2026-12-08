#!/usr/bin/env bash
# Builds the app, starts an isolated server on loopback with synthetic data and
# captures every view at phone and desktop widths. Output: screenshots/ (ignored).
# Options: HOMESCORE_SCREENSHOTS=<dir> HOMESCORE_SCREENSHOT_LOCALE=pl|en
#          HOMESCORE_SCREENSHOT_THEME=light|dark HOMESCORE_SCREENSHOT_ONLY=<route part>
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
pid=
cleanup() {
  if [[ -n $pid ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
(cd "$root/frontend" && npx vite build --logLevel error)
(cd "$root/backend" && go build -o "$tmp/homescore" ./cmd/homescore)
HOMESCORE_HOST=127.0.0.1 HOMESCORE_PORT=15342 HOMESCORE_DATA_DIR="$tmp/data" \
  HOMESCORE_WEB_DIR="$root/frontend/dist" "$tmp/homescore" > "$tmp/server.log" 2>&1 &
pid=$!
for ((i=0;i<50;i++)); do
  if curl -fsS http://127.0.0.1:15342/api/session >/dev/null 2>&1; then break; fi
  kill -0 "$pid" || { cat "$tmp/server.log"; exit 1; }
  sleep .1
done
kill -0 "$pid" || { cat "$tmp/server.log"; exit 1; }
export HOMESCORE_SCREENSHOTS="${HOMESCORE_SCREENSHOTS:-$root/screenshots}"
(cd "$root/frontend" && node browser/screenshots.mjs)
echo "Screenshots and contact sheets: $HOMESCORE_SCREENSHOTS"
