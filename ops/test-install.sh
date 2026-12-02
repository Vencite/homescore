#!/usr/bin/env bash
set -euo pipefail

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export FIXTURE=$tmp
mkdir "$tmp/bin" "$tmp/assets"
version=v9.9.9
commit=1111111111111111111111111111111111111111
digest=sha256:2222222222222222222222222222222222222222222222222222222222222222
export version commit
expect() {
  local code=$1 message=$2 actual=0
  shift 2
  "$@" >"$tmp/stdout" 2>"$tmp/stderr" || actual=$?
  [[ $actual == "$code" ]] || { cat "$tmp/stderr" >&2; return 1; }
  grep -Fq -- "$message" "$tmp/stdout" "$tmp/stderr"
}
expect 0 Usage bash ops/install.sh --help
expect 2 'Missing value' bash ops/install.sh --version
expect 2 'Port must' bash ops/install.sh --version "$version" --port 65536
expect 2 'IANA timezone' bash ops/install.sh --version "$version" --timezone ../invalid
expect 2 'preserves the port' bash ops/install.sh --version "$version" --adopt --port 1234

# Redirect the privileged destinations and prerequisites in a fixture copy.
# shellcheck disable=SC2016
sed -e 's|^export PATH=.*|export PATH=$FIXTURE/bin:$PATH|' \
  -e 's|\[\[ \$EUID == 0 \]\].*|:|' \
  -e 's|\[\[ -d /run/systemd/system \]\].*|:|' \
  -e 's|\[\[ -S /var/run/docker.sock.*|:|' \
  -e 's|/usr/bin/docker|docker|g' \
  -e 's|state=/var/lib/homescore-updater|state=$FIXTURE/state|' \
  -e 's|^private_path "\$directory"$|:|' -e 's|^private_path "\$state"$|:|' \
  ops/install.sh > "$tmp/assets/install.sh"
for name in curl docker install ss tailscale; do cp /dev/null "$tmp/bin/$name"; chmod +x "$tmp/bin/$name"; done
cat > "$tmp/bin/install" <<'MOCK'
#!/usr/bin/env bash
args=()
while (($#)); do
  case $1 in -o|-g) shift 2 ;; *) args+=("$1"); shift ;; esac
done
exec /usr/bin/install "${args[@]}"
MOCK
cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
case "$*" in
  *' info '*) echo '[]' ;;
  *' compose version'|*' ps -aq '*|*' volume ls '*) ;;
  *) printf 'Unexpected Docker command: %s\n' "$*" >&2; exit 23 ;;
esac
MOCK
cat > "$tmp/bin/curl" <<'MOCK'
#!/usr/bin/env bash
while [[ $1 != https://* ]]; do shift; done
case $1 in
  */releases/tags/*) file=metadata.json ;;
  */git/ref/tags/*) file=tag.json ;;
  *) file=${1##*/} ;;
esac
[[ ${OMIT:-} != "$file" ]] || exit 22
cp "$FIXTURE/assets/$file" "$3"
if [[ ${CORRUPT:-} == "$file" ]]; then printf 'corrupt\n' >> "$3"; fi
MOCK
cat > "$tmp/bin/ss" <<'MOCK'
#!/usr/bin/env bash
echo 'mock loopback listener'
MOCK
cat > "$tmp/assets/homescore-updater-linux-amd64" <<'MOCK'
#!/usr/bin/env bash
[[ $1 == --version ]] && printf '%s %s\n' "$version" "$commit"
MOCK
bash ops/release-manifest.sh "$version" "$commit" "$digest" > "$tmp/assets/homescore-release.json"
printf '{"object":{"type":"commit","sha":"%s"}}\n' "$commit" > "$tmp/assets/tag.json"
tar -C ops -czf "$tmp/assets/homescore-install-support.tar.gz" install-updater.sh homescore-updater.service homescore-updater.timer tailscale-serve.sh
(
  cd -- "$tmp/assets"
  sha256sum homescore-release.json install.sh homescore-install-support.tar.gz homescore-updater-linux-amd64 > SHA256SUMS
  sha256sum homescore-release.json install.sh homescore-install-support.tar.gz homescore-updater-linux-amd64 SHA256SUMS |
    jq -Rn --arg tag "$version" '[inputs | split("  ") | {digest:("sha256:"+.[0]),name:.[1],state:"uploaded"}] |
      {tag_name:$tag,draft:false,prerelease:false,assets:.}' > metadata.json
)
run=(bash "$tmp/assets/install.sh" --version "$version" --directory "$tmp/home" --yes)
expect 1 'already occupied' "${run[@]}"
[[ ! -e $tmp/home/compose.yaml ]]
export CORRUPT=homescore-updater-linux-amd64
expect 1 'SHA-256 mismatch' "${run[@]}"
unset CORRUPT
export OMIT=homescore-install-support.tar.gz
expect 1 'Could not download' "${run[@]}"
unset OMIT
touch "$tmp/state/transaction.json"
expect 1 'awaiting recovery' "${run[@]}"

cat > "$tmp/bin/tailscale" <<'MOCK'
#!/usr/bin/env bash
if [[ $* == 'serve get-config --service=svc:fixture' ]]; then
  printf '%s\n' "$CONFIG"
elif [[ $* == 'serve --service=svc:fixture --https=443 --bg --yes http://127.0.0.1:8080' ]]; then
  touch "$FIXTURE/configured"
  echo 'Approval from an admin is required'
else
  exit 23
fi
MOCK
export PATH="$tmp/bin:$PATH"
export CONFIG='{"version":"0.0.1","endpoints":{"tcp:443":"http://127.0.0.1:9000"}}'
expect 1 'It was preserved' bash ops/tailscale-serve.sh fixture 127.0.0.1:8080
[[ ! -e $tmp/configured ]]
CONFIG='{"version":"0.0.1","endpoints":{"tcp:443":"http://127.0.0.1:8080"}}'
expect 0 'already points at HomeScore' bash ops/tailscale-serve.sh fixture 127.0.0.1:8080
[[ ! -e $tmp/configured ]]
CONFIG='{}'
expect 0 'Approval from an admin' bash ops/tailscale-serve.sh fixture 127.0.0.1:8080
[[ -e $tmp/configured ]]
echo 'Installer validation, checksum, occupied port, active transaction and Tailscale checks passed.'
