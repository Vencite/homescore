#!/usr/bin/env bash
set -euo pipefail
[[ $GITHUB_REPOSITORY == Vencite/homescore && $(git rev-parse HEAD) == "$GITHUB_SHA" ]]
package='user/packages/container/homescore'
image='ghcr.io/vencite/homescore'
if meta=$(gh api "$package" 2>&1); then
  if ! jq -e --arg publish "$PUBLISH" '
    .visibility == "private" and (.owner.login | ascii_downcase) == "vencite" and
    ((.repository.full_name // "" | ascii_downcase) as $repo |
      $repo == "vencite/homescore" or ($publish == "false" and $repo == ""))
  ' <<< "$meta" >/dev/null; then
    echo 'Confirm Private visibility and connect the GHCR package to Vencite/homescore before publishing.' >&2
    exit 1
  fi
  if [[ $PUBLISH == true ]]; then
    tags=$(gh api --paginate "$package/versions?per_page=100" --jq '.[].metadata.container.tags[]?')
    if grep -Fxq "$VERSION" <<< "$tags"; then
      echo 'The OCI tag already exists. Review the release recovery procedure.' >&2
      exit 1
    fi
  fi
elif [[ $meta != *'HTTP 404'* ]]; then
  echo 'Cannot verify GHCR package settings.' >&2
  exit 1
fi

tag=$VERSION
if [[ $PUBLISH != true ]]; then tag="rehearsal-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"; fi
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
if ! gh api "$package" | jq -e '.visibility == "private" and (.repository.full_name // "" | ascii_downcase) == "vencite/homescore"' >/dev/null; then
  echo 'GHCR did not confirm a private package linked to Vencite/homescore.' >&2
  exit 1
fi
if anonymous=$(docker --config "$temp/anonymous" pull --platform linux/amd64 "$ref" 2>&1) ||
   ! grep -Eqi 'unauthorized|denied|authentication required|status code: (401|403)' <<< "$anonymous"; then
  echo 'Anonymous pull was not explicitly denied.' >&2
  exit 1
fi
docker --config "$temp/auth" pull --platform linux/amd64 "$ref"
[[ $(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$ref") == linux/amd64 ]]
[[ $(docker run --rm "$ref" version) == "$VERSION" ]]
[[ $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$ref") == "$GITHUB_SHA" ]]
bash ops/release-manifest.sh "$VERSION" "$GITHUB_SHA" "$digest" > "$temp/homescore-release.json"
jq -e --arg v "$VERSION" --arg s "$GITHUB_SHA" --arg d "$digest" \
  '.version == $v and .commit == $s and .digest == $d and .platforms == ["linux/amd64"]' "$temp/homescore-release.json" >/dev/null
printf 'digest=%s\n' "$digest" >> "$GITHUB_OUTPUT"
