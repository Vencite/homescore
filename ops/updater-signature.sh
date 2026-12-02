#!/usr/bin/env bash
# Verify the signed host manifest before using any field from it.
set -euo pipefail

[[ $# == 5 ]] || { echo 'Usage: updater-signature.sh METADATA SIGNATURE BINARY PUBLIC_KEY INSTALLED_VERSION' >&2; exit 2; }
metadata=$1 signature=$2 binary=$3 key=$4 installed=$5
[[ $(stat -c %s -- "$metadata") -le 16384 && $(stat -c %s -- "$signature") == 64 ]] ||
  { echo 'Invalid signed updater metadata or signature size.' >&2; exit 1; }
openssl pkey -pubin -in "$key" -text -noout | grep -Fxq 'ED25519 Public-Key:' ||
  { echo 'Expected an Ed25519 trust anchor.' >&2; exit 1; }
openssl pkeyutl -verify -pubin -inkey "$key" -rawin -in "$metadata" -sigfile "$signature" >/dev/null ||
  { echo 'Updater signature is untrusted.' >&2; exit 1; }
candidate=$(jq -er '
  select(.format == 1 and .hostProtocol == 1 and .stateFormat == 1 and
    .platform == "linux/amd64" and .minAppVersion == "v0.2.0") |
  select(.release | test("^v(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$")) |
  select(.commit | test("^[a-f0-9]{40}$")) |
  select(.updaterVersion | test("^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$")) |
  select(.minUpdaterVersion | test("^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$")) |
  select(.sha256 | test("^[a-f0-9]{64}$")) | .updaterVersion
' "$metadata") || { echo 'Unsupported signed updater metadata.' >&2; exit 1; }
[[ $installed =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || exit 1
minimum=$(jq -r .minUpdaterVersion "$metadata")
[[ $candidate != "$installed" && $(printf '%s\n%s\n' "$candidate" "$installed" | LC_ALL=C sort -V | tail -1) == "$candidate" &&
   $(printf '%s\n%s\n' "$minimum" "$installed" | LC_ALL=C sort -V | tail -1) == "$installed" ]] ||
  { echo 'Updater downgrade, repeat or unsupported upgrade path.' >&2; exit 1; }
[[ $(sha256sum -- "$binary" | cut -d ' ' -f1) == "$(jq -r .sha256 "$metadata")" ]] ||
  { echo 'Updater payload SHA-256 mismatch.' >&2; exit 1; }
printf '%s\n' "$candidate"
