#!/usr/bin/env bash
set -euo pipefail
[[ $GITHUB_REPOSITORY == Vencite/homescore && $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
package='user/packages/container/homescore'
image='ghcr.io/vencite/homescore'
tag=$VERSION
if [[ $PUBLISH != true ]]; then tag="rehearsal-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"; fi

check_package() {
  jq -c '{name, type:.package_type, visibility, owner:.owner.login, repository:.repository.full_name}' <<< "$1"
  # The Packages API may omit repository. Confirm effective repository access by pushing and pulling the labeled digest.
  jq -e --arg repo "$GITHUB_REPOSITORY" '
    .name == "homescore" and .package_type == "container" and .visibility == "private" and
    ((.owner.login // "") | ascii_downcase) == "vencite" and
    (.repository == null or ((.repository.full_name // "") | ascii_downcase) == ($repo | ascii_downcase))
  ' <<< "$1" >/dev/null
}

if meta=$(gh api "$package" 2>&1); then
  echo 'GitHub Packages preflight HTTP 200:'
  if ! check_package "$meta"; then
    echo 'Expected the private Vencite/homescore container package and no conflicting repository source.' >&2
    exit 1
  fi
  tags=$(gh api --paginate "$package/versions?per_page=100" --jq '.[].metadata.container.tags[]?')
  if grep -Fxq "$tag" <<< "$tags"; then
    echo 'The OCI tag already exists. Review the release recovery procedure.' >&2
    exit 1
  fi
elif [[ $meta != *'HTTP 404'* ]]; then
  echo 'Cannot read GHCR package settings with the workflow token.' >&2
  exit 1
fi

temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
mkdir "$temp/auth" "$temp/anonymous"
printf '{"auths":{"ghcr.io":{}}}\n' | tee "$temp/auth/config.json" > "$temp/anonymous/config.json"
printf '%s' "$GH_TOKEN" | docker --config "$temp/auth" login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
# GHCR rejected the attestation index after accepting its blobs. Publish one amd64 manifest.
docker build --platform linux/amd64 --provenance=false \
  --build-arg "HOMESCORE_VERSION=$VERSION" --build-arg "HOMESCORE_COMMIT=$GITHUB_SHA" \
  --label "org.opencontainers.image.version=$VERSION" --label "org.opencontainers.image.revision=$GITHUB_SHA" \
  --label "org.opencontainers.image.source=https://github.com/$GITHUB_REPOSITORY" -t "$image:$tag" .
docker --config "$temp/auth" push "$image:$tag" | tee "$temp/push"
digest=$(sed -nE 's/.*digest: (sha256:[a-f0-9]{64}).*/\1/p' "$temp/push")
[[ $digest =~ ^sha256:[a-f0-9]{64}$ ]]
ref=$image@$digest
if ! meta=$(gh api "$package"); then
  echo 'The workflow token could not read package metadata after publishing.' >&2
  exit 1
fi
echo 'GitHub Packages after push HTTP 200:'
if ! check_package "$meta"; then
  echo 'GHCR did not confirm private package identity or returned a different source repository.' >&2
  exit 1
fi
if anonymous=$(docker --config "$temp/anonymous" pull --platform linux/amd64 "$ref" 2>&1) ||
   ! grep -Eqi 'unauthorized|denied|authentication required|status code: (401|403)' <<< "$anonymous"; then
  echo 'Anonymous pull was not explicitly denied.' >&2
  exit 1
fi
echo 'Anonymous registry pull denied.'
docker --config "$temp/auth" pull --platform linux/amd64 "$ref"
docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$ref" | grep -Fx "$ref"
[[ $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.source"}}' "$ref") == "https://github.com/$GITHUB_REPOSITORY" ]]
[[ $(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$ref") == linux/amd64 ]]
[[ $(docker run --rm "$ref" version) == "$VERSION" ]]
[[ $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$ref") == "$GITHUB_SHA" ]]
bash ops/release-manifest.sh "$VERSION" "$GITHUB_SHA" "$digest" > "$temp/homescore-release.json"
jq -e --arg v "$VERSION" --arg s "$GITHUB_SHA" --arg d "$digest" \
  '.version == $v and .commit == $s and .digest == $d and .platforms == ["linux/amd64"]' "$temp/homescore-release.json" >/dev/null
printf 'digest=%s\n' "$digest" >> "$GITHUB_OUTPUT"
