#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
openssl genpkey -algorithm ED25519 -out "$tmp/test.key"
openssl pkey -in "$tmp/test.key" -pubout -out "$tmp/test.pub"
openssl genpkey -algorithm ED25519 -out "$tmp/untrusted.key"
openssl pkey -in "$tmp/untrusted.key" -pubout -out "$tmp/untrusted.pub"
printf 'fixture binary\n' > "$tmp/binary"
sha=$(sha256sum "$tmp/binary" | cut -d ' ' -f1)
jq -n --arg hash "$sha" '{
 format:1,hostProtocol:1,stateFormat:1,platform:"linux/amd64",minAppVersion:"v0.2.0",
 release:"v0.2.1",commit:("a"*40),updaterVersion:"1.0.0",minUpdaterVersion:"0.2.0",sha256:$hash
}' > "$tmp/metadata"
sign() { openssl pkeyutl -sign -inkey "$tmp/test.key" -rawin -in "$tmp/metadata" -out "$tmp/signature"; }
verify() { bash ops/updater-signature.sh "$tmp/metadata" "$tmp/signature" "$tmp/binary" "$tmp/$1.pub" "$2"; }
reject() {
  if "$@" >/dev/null 2>&1; then
    echo 'Unexpectedly accepted updater fixture.' >&2
    exit 1
  fi
}
sign
[[ $(verify test 0.2.0) == 1.0.0 ]]
reject verify untrusted 0.2.0
reject verify test 0.1.9
reject verify test 1.0.0
reject verify test 1.0.1
printf 'corrupt\n' >> "$tmp/binary"
reject verify test 0.2.0
printf 'fixture binary\n' > "$tmp/binary"
jq '.hostProtocol=2' "$tmp/metadata" > "$tmp/changed"
mv "$tmp/changed" "$tmp/metadata"
reject verify test 0.2.0
sign
reject verify test 0.2.0
rm "$tmp/signature"
reject verify test 0.2.0
echo 'Signed updater verification rejects missing, tampered, untrusted, incompatible and downgraded assets.'

# Exercise the activation state machine with fake systemd and Docker, isolated
# from the workstation's executables, privileges and state.
export FIXTURE=$tmp
mkdir "$tmp/commands" "$tmp/sbin" "$tmp/host" "$tmp/host/public" "$tmp/assets"
# shellcheck disable=SC2016
sed -e 's|^export PATH=.*|export PATH=$FIXTURE/commands:$PATH|' \
  -e 's/ \&\& \$EUID == 0//' -e 's|/usr/local/sbin|$FIXTURE/sbin|g' \
  -e 's|/var/lib/homescore-updater|$FIXTURE/host|g' \
  -e 's|/etc/homescore-updater-trust.pem|$FIXTURE/test.pub|g' \
  -e 's|/usr/bin/docker|docker|g' ops/activate-updater.sh > "$tmp/activate.sh"
cp ops/updater-signature.sh "$tmp/updater-signature.sh"
cat > "$tmp/commands/install" <<'MOCK'
#!/usr/bin/env bash
args=()
while (($#)); do
  case $1 in -o|-g) shift 2 ;; *) args+=("$1"); shift ;; esac
done
exec /usr/bin/install "${args[@]}"
MOCK
cat > "$tmp/commands/stat" <<'MOCK'
#!/usr/bin/env bash
if [[ $1 == -c && $2 == '%u:%a' ]]; then
  shift 2
  [[ $1 != -- ]] || shift
  mode=$(/usr/bin/stat -c '%a' "$1")
  echo "0:$mode"
else
  exec /usr/bin/stat "$@"
fi
MOCK
cat > "$tmp/commands/docker" <<'MOCK'
#!/usr/bin/env bash
case "$*" in
  *'ps -q homescore') echo abcdefabcdef ;;
  *' exec '*) echo '{"version":"v0.2.0","commit":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}' ;;
  *' inspect '*) echo '[{"State":{"Running":true},"Image":"fixture","HostConfig":{"PortBindings":{}},"Mounts":[]}]' ;;
  *) exit 2 ;;
esac
MOCK
cat > "$tmp/commands/systemctl" <<'MOCK'
#!/usr/bin/env bash
case "$*" in
  'is-enabled --quiet homescore-updater.timer'|'is-active --quiet homescore-updater.timer') exit 1 ;;
  'is-active --quiet homescore-updater.service') [[ -f $FIXTURE/running ]] ;;
  'stop homescore-updater.service') rm -f "$FIXTURE/running" ;;
  'start homescore-updater.service')
    identity=$("$FIXTURE/sbin/homescore-updater" --updater-version) || identity=0.2.0
    [[ ${FAIL_START:-} != "$identity" ]] || exit 1
    touch "$FIXTURE/running"
    echo '"heartbeat"' > "$FIXTURE/host/public/heartbeat.json"
    jq -n --arg version "$identity" '{version:$version,protocol:1,pid:42}' > "$FIXTURE/host/worker-start.json"
    ;;
  'show --property MainPID --value homescore-updater.service') echo 42 ;;
  *) exit 2 ;;
esac
MOCK
chmod +x "$tmp/commands/"*
printf 'homescore\n' > "$tmp/host/project"
printf '{}\n' > "$tmp/host/compose.json"
printf '{}\n' > "$tmp/host/image.json"
printf '#!/usr/bin/env bash\nexit 2\n' > "$tmp/previous"
install -m 755 "$tmp/previous" "$tmp/sbin/homescore-updater"
cat > "$tmp/assets/homescore-updater-linux-amd64" <<'MOCK'
#!/usr/bin/env bash
case $1 in
  --updater-version) echo 1.0.0 ;;
  --version) echo 'v0.2.1 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' ;;
  *) exit 2 ;;
esac
MOCK
chmod +x "$tmp/assets/homescore-updater-linux-amd64"
sha=$(sha256sum "$tmp/assets/homescore-updater-linux-amd64" | cut -d ' ' -f1)
jq --arg sha "$sha" '.hostProtocol=1 | .sha256=$sha' "$tmp/metadata" > "$tmp/assets/homescore-updater.json"
openssl pkeyutl -sign -inkey "$tmp/test.key" -rawin -in "$tmp/assets/homescore-updater.json" -out "$tmp/assets/homescore-updater.json.sig"
activate() { bash "$tmp/activate.sh" "$tmp/assets" homescore true; }
touch "$tmp/host/transaction.json"
reject activate
cmp "$tmp/previous" "$tmp/sbin/homescore-updater"
rm "$tmp/host/transaction.json"
export FAIL_START=1.0.0
reject activate
cmp "$tmp/previous" "$tmp/sbin/homescore-updater"
[[ ! -e $tmp/host/host-activation/pending.json ]]
rm "$tmp/running"
unset FAIL_START
activate
[[ $("$tmp/sbin/homescore-updater" --updater-version) == 1.0.0 ]]
cmp "$tmp/previous" "$tmp/host/host-activation/previous"
echo 'Mock activation rejects active app transactions, rolls back a failed start, and verifies a successful replacement.'
rm "$tmp/running"
cp "$tmp/host/host-activation/last-success.json" "$tmp/host/host-activation/pending.json"
export FAIL_START=0.2.0
reject activate
cmp "$tmp/previous" "$tmp/sbin/homescore-updater"
[[ -f $tmp/host/host-activation/pending.json ]]
unset FAIL_START
activate
[[ ! -e $tmp/host/host-activation/pending.json && -f $tmp/running ]]
echo 'Mock recovery retains its marker on rollback failure and resumes a pending activation.'
