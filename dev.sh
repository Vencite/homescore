#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND_DIR="$ROOT_DIR/frontend"

if [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT_DIR/.env"
  set +a
fi

FRONTEND_PORT="${FRONTEND_PORT:-5173}"
POCKETBASE_PORT="${POCKETBASE_PORT:-8090}"
VITE_POCKETBASE_URL="${VITE_POCKETBASE_URL:-http://127.0.0.1:$POCKETBASE_PORT}"
export VITE_POCKETBASE_URL

need() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Brak wymaganego narzedzia: $1" >&2
    exit 1
  fi
}

need docker
need node
need npm

if ! docker compose version >/dev/null 2>&1; then
  echo "Brak Docker Compose v2: wymagane 'docker compose'." >&2
  exit 1
fi

cd "$ROOT_DIR"

echo "Start PocketBase..."
docker compose up -d pocketbase

if [ ! -d "$FRONTEND_DIR/node_modules" ]; then
  echo "Instalacja zaleznosci frontendu..."
  (cd "$FRONTEND_DIR" && npm install)
fi

echo
echo "HomeScore dev"
echo "Frontend:         http://localhost:$FRONTEND_PORT"
echo "PocketBase API:   http://localhost:$POCKETBASE_PORT/api/health"
echo "PocketBase admin: http://localhost:$POCKETBASE_PORT/_/"
echo
echo "Ctrl+C zatrzymuje frontend. PocketBase zatrzymasz: docker compose down"
echo

cd "$FRONTEND_DIR"
exec npm run dev -- --host 127.0.0.1 --port "$FRONTEND_PORT" --strictPort
