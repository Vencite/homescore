#!/usr/bin/env bash
set -euo pipefail
[[ $# == 2 && $1 =~ ^[a-z][a-z0-9-]{0,62}$ && $2 =~ ^127\.0\.0\.1:[1-9][0-9]{0,4}$ ]] || exit 2
service=svc:$1
target=http://$2
config=$(tailscale serve get-config --service="$service")
if ! jq -e 'type=="object" and length==0' <<<"$config" >/dev/null; then
  if jq -e --arg target "$target" '
    .version == "0.0.1" and .endpoints == {"tcp:443":$target}  ' <<<"$config" >/dev/null; then
    printf '%s already points at HomeScore. Check its approval in the Tailscale admin console.\n' "$service"
    exit 0
  fi
  printf '%s already has a configuration. It was preserved; choose another Service or verify it manually.\n' "$service" >&2
  exit 1
fi
# The CLI reports when this service host still needs admin approval.
tailscale serve --service="$service" --https=443 --bg --yes "$target"
