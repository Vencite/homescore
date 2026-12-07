#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -f "$root/.env" ]; then
  set -a
  source "$root/.env"
  set +a
fi

export HOMESCORE_DATA_DIR="${HOMESCORE_DATA_DIR:-$root/.data}"
export HOMESCORE_HOST=127.0.0.1
export HOMESCORE_PORT="${HOMESCORE_PORT:-8080}"
export HOMESCORE_DEV_LOGIN="${HOMESCORE_DEV_LOGIN:-true}"
frontend_port="${FRONTEND_PORT:-5173}"

if [ ! -x "$root/frontend/node_modules/.bin/vite" ]; then
  npm --prefix "$root/frontend" ci
fi

build_dir="$(mktemp -d)"
backend_pid=''
frontend_pid=''
cleanup() {
  trap - EXIT
  if [ -n "$backend_pid" ]; then kill "$backend_pid" 2>/dev/null || true; fi
  if [ -n "$frontend_pid" ]; then kill "$frontend_pid" 2>/dev/null || true; fi
  wait || true
  rm -r -- "$build_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

fingerprint() {
  find "$root/backend" -type f \( -name '*.go' -o -name '*.sql' -o -name 'go.mod' -o -name 'go.sum' \) \
    -exec cksum {} + | sort | cksum
}

build() {
  (cd "$root/backend" && go build -o "$build_dir/homescore" ./cmd/homescore)
}

start_backend() {
  "$build_dir/homescore" &
  backend_pid=$!
}

last="$(fingerprint)"
build
start_backend
(cd "$root/frontend" && exec ./node_modules/.bin/vite --host 127.0.0.1 --port "$frontend_port" --strictPort) &
frontend_pid=$!

while kill -0 "$frontend_pid" && kill -0 "$backend_pid"; do
  sleep 1
  changed="$(fingerprint)"
  if [ "$last" != "$changed" ]; then
    last="$changed"
    if build; then
      kill "$backend_pid"
      wait "$backend_pid" || true
      start_backend
    fi
  fi
done

if ! kill -0 "$frontend_pid"; then wait "$frontend_pid"; else wait "$backend_pid"; fi
