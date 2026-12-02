#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $# == 4 ]] || { echo 'Usage: sign-updater.sh RELEASE_ASSET_DIR UPDATER_VERSION MIN_UPDATER_VERSION ED25519_PRIVATE_KEY' >&2; exit 2; }
directory=$1 updater=$2 minimum=$3 key=$4
semver='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
[[ $updater =~ $semver && $minimum =~ $semver ]] || exit 2
manifest=$directory/homescore-release.json
binary=$directory/homescore-updater-linux-amd64
sha=$(sha256sum -- "$binary" | cut -d ' ' -f1)
release=$(jq -er .version "$manifest")
commit=$(jq -er .commit "$manifest")
[[ $("$binary" --version) == "$release $commit" && $("$binary" --updater-version) == "$updater" ]] ||
  { echo 'The updater binary identity disagrees with the release or updater version.' >&2; exit 1; }
support=$directory/homescore-install-support.tar.gz
activation=$(tar -xOzf "$support" activate-updater.sh | sha256sum | cut -d ' ' -f1)
verifier=$(tar -xOzf "$support" updater-signature.sh | sha256sum | cut -d ' ' -f1)
metadata=$directory/homescore-updater.json
jq -n --arg release "$release" --arg commit "$commit" --arg version "$updater" --arg minimum "$minimum" --arg sha "$sha" --arg activation "$activation" --arg verifier "$verifier" '
 {format:1,hostProtocol:1,stateFormat:1,platform:"linux/amd64",minAppVersion:"v0.2.0",
  $release,$commit,updaterVersion:$version,minUpdaterVersion:$minimum,sha256:$sha,activationSha256:$activation,verifierSha256:$verifier}
' > "$metadata"
openssl pkeyutl -sign -inkey "$key" -rawin -in "$metadata" -out "$metadata.sig"
