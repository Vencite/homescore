#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $# == 4 ]] || { echo 'Usage: build-release-assets.sh VERSION COMMIT DIGEST DIRECTORY' >&2; exit 2; }
version=$1 commit=$2 digest=$3
out=$(realpath -m -- "$4")
[[ $(git rev-parse HEAD) == "$commit" && -z $(git status --porcelain) ]]
mkdir -p -- "$out"
bash ops/release-manifest.sh "$version" "$commit" "$digest" > "$out/homescore-release.json"
install -m 0755 ops/install.sh "$out/install.sh"
tar -C ops -czf "$out/homescore-install-support.tar.gz" install-updater.sh homescore-updater.service homescore-updater.timer tailscale-serve.sh updater-signature.sh activate-updater.sh
updater_version=$(<ops/updater-version)
(cd backend && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath \
    -ldflags "-X main.version=$version -X main.commit=$commit -X main.updaterVersion=$updater_version" -o "$out/homescore-updater-linux-amd64" ./cmd/homescore-updater)
[[ $("$out/homescore-updater-linux-amd64" --version) == "$version $commit" ]]
[[ $("$out/homescore-updater-linux-amd64" --updater-version) == "$updater_version" ]]
bash -n "$out/install.sh"
(
  cd -- "$out"
  sha256sum homescore-release.json install.sh homescore-install-support.tar.gz homescore-updater-linux-amd64 > SHA256SUMS
  sha256sum --strict -c SHA256SUMS
)
