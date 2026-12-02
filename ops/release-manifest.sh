#!/usr/bin/env bash
set -euo pipefail
semver='^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
if [[ $# != 3 || ! $1 =~ $semver || ! $2 =~ ^[a-f0-9]{40}$ || ! $3 =~ ^sha256:[a-f0-9]{64}$ ]]; then
  echo 'Usage: release-manifest.sh vMAJOR.MINOR.PATCH COMMIT sha256:DIGEST' >&2
  exit 2
fi
jq -n --arg version "$1" --arg commit "$2" --arg digest "$3" '{
  format:1, $version, $commit, image:"ghcr.io/vencite/homescore", $digest,
  platforms:["linux/amd64"], minUpdater:1, migration:"sqlite-backup", minAppVersion:"v0.2.0"
}'
