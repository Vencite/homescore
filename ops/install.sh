#!/usr/bin/env bash
set -euo pipefail
umask 077
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

usage() {
  cat <<'HELP'
Usage: sudo bash install.sh --version vX.Y.Z [OPTIONS]
  --directory PATH       Install directory (default /srv/homescore)
  --project NAME         Docker Compose project (default homescore)
  --port NUMBER          IPv4 loopback port for fresh installations (default 8080)
  --timezone ZONE        IANA timezone for fresh installations (default Europe/Warsaw)
  --auto on|off          Automatic installation for fresh installs (default off)
  --https                Use secure cookies for HTTPS clients on a fresh install
  --upgrade-updater      Activate a signed updater on an existing managed installation
  --legacy-updater       Explicitly identify an original v0.2.0 updater for bootstrap
  --adopt                Attach to an existing running HomeScore Compose service
  --tailscale NAME       Configure a named Tailscale Service on request
  --yes                  Non-interactive confirmation
  --help                 Print usage
HELP
}
fail() { printf '%s\n' "$*" >&2; exit 1; }
invalid() { printf '%s\n' "$*" >&2; usage >&2; exit 2; }
version='' directory=/srv/homescore project=homescore port=8080 timezone=Europe/Warsaw auto=off secure=false
adopt=false upgrade=false legacy=false yes=false serve='' fresh_options=false project_given=false
while (($#)); do
  case $1 in
    --help|-h) usage; exit 0 ;;
    --legacy-updater) legacy=true; shift ;;
    --upgrade-updater) upgrade=true; shift ;;
    --adopt) adopt=true; shift ;;
    --https) secure=true; fresh_options=true; shift ;;
    --yes) yes=true; shift ;;
    --version|--directory|--project|--port|--timezone|--auto|--tailscale)
      if (($# < 2)) || [[ -z $2 || $2 == --* ]]; then invalid "Missing value for $1."; fi
      case $1 in
        --version) version=$2 ;;
        --directory) directory=$2 ;;
        --project) project=$2; project_given=true ;;
        --port) port=$2; fresh_options=true ;;
        --timezone) timezone=$2; fresh_options=true ;;
        --auto) auto=$2; fresh_options=true ;;
        --tailscale) serve=$2 ;;
      esac
      shift 2 ;;
    *) invalid "Unknown option: $1" ;;
  esac
done
[[ $version =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || invalid 'Supply a stable --version such as v1.2.3.'
[[ $project =~ ^[a-z0-9][a-z0-9_-]{0,62}$ && $directory == /* && $directory != / ]] || invalid 'Use an absolute installation directory and a valid Compose project name.'
if [[ ! $port =~ ^[1-9][0-9]{0,4}$ ]] || ((port > 65535)); then invalid 'Port must be from 1 through 65535.'; fi
[[ $timezone =~ ^[A-Za-z0-9_+-]+(/[A-Za-z0-9_+-]+)*$ && -f /usr/share/zoneinfo/$timezone ]] || invalid 'Choose an installed IANA timezone.'
[[ $auto == on || $auto == off ]] || invalid '--auto must be on or off.'
[[ -z $serve || $serve =~ ^[a-z][a-z0-9-]{0,61}[a-z0-9]$ || $serve =~ ^[a-z]$ ]] || invalid 'Use a valid Tailscale Service name without the svc: prefix.'
[[ $legacy == false || $upgrade == true ]] || invalid '--legacy-updater requires --upgrade-updater.'
if [[ $upgrade == true && ( $adopt == true || $fresh_options == true || -n $serve ) ]]; then
  invalid 'Host updater activation is a separate operation.'
fi
[[ $adopt == false || $fresh_options == false ]] || invalid 'An adoption preserves the port, timezone, cookies and update preference.'

[[ $EUID == 0 ]] || fail 'Review the installer and run it with sudo.'
[[ $(uname -sm) == 'Linux x86_64' ]] || fail 'HomeScore requires Linux amd64.'
for executable in curl jq sha256sum tar flock ss stat systemctl realpath od tr; do
  command -v "$executable" >/dev/null || fail "Install $executable before running HomeScore setup."
done
[[ -d /run/systemd/system ]] || fail 'Boot the host or container with systemd before installing.'
[[ -S /var/run/docker.sock && -x /usr/bin/docker ]] || fail 'Install and start rootful Docker Engine on /var/run/docker.sock.'
docker=(/usr/bin/docker --host unix:///var/run/docker.sock)
"${docker[@]}" info --format '{{json .SecurityOptions}}' | jq -e 'all(.[]?; contains("rootless") | not)' >/dev/null ||
  fail 'Cannot access a rootful Docker daemon.'
"${docker[@]}" compose version >/dev/null || fail 'Install the Docker Compose v2 plugin.'
state=/var/lib/homescore-updater

# Resolve trusted system directories before interpreting Compose or writing root-owned state.
private_path() {
  local parent=$1 uid mode
  while [[ $parent != / ]]; do
    if [[ -e $parent || -L $parent ]]; then
      [[ -d $parent && ! -L $parent ]] || fail "Expected a real directory at $parent."
      read -r uid mode < <(stat -c '%u %a' -- "$parent")
      if [[ $uid != 0 ]] || (( (8#$mode & 022) != 0 )); then fail "Directory must be root-owned and protected from writes: $parent."; fi
    fi
    parent=$(dirname -- "$parent")
  done
}
directory=$(realpath -ms -- "$directory")
private_path "$directory"
private_path "$state"
install -d -o 0 -g 0 -m 0700 "$state"
exec 8>"$state/installer.lock"
flock -n 8 || fail 'Another installer is running.'
[[ ! -e $state/transaction.json && ! -e $state/public/maintenance && ! -e $state/inbox/request.json ]] ||
  fail 'An updater operation is active, queued or awaiting recovery.'
if [[ -f $state/project ]]; then
  managed=$(<"$state/project")
  [[ $managed =~ ^[a-z0-9][a-z0-9_-]{0,62}$ ]] || fail 'Invalid saved Compose project.'
  [[ $project_given == false || $project == "$managed" ]] || fail 'This host already has a managed project.'
  if [[ $fresh_options == true ]]; then printf '%s\n' 'Keeping settings of the existing managed installation.'; fi
  project=$managed
fi
if [[ $adopt == true && $project_given == false && ! -f $state/project ]]; then
  ids=$("${docker[@]}" ps -q --filter label=com.docker.compose.service=homescore)
  [[ -n $ids ]] || fail 'No running Compose HomeScore container was found.'
  mapfile -t ids <<<"$ids"
  detected=$("${docker[@]}" inspect "${ids[@]}" | jq -er --arg path "$directory" '
    [ .[] | .Config.Labels | select(.["com.docker.compose.project.working_dir"]==$path) | .["com.docker.compose.project"] ] |
    select(length==1) | .[0] | select(test("^[a-z0-9][a-z0-9_-]{0,62}$"))
  ') || fail 'Cannot uniquely detect the project for that directory. Supply --project after reviewing Compose.'
  project=$detected
fi
if [[ $yes == false ]]; then
  [[ -t 0 ]] || invalid 'Use --yes for non-interactive installation.'
  printf 'HomeScore %s, Compose project %s, directory %s. Continue? [y/N] ' "$version" "$project" "$directory"
  read -r answer
  [[ $answer == y || $answer == Y || $answer == yes ]] || exit 1
fi

tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
repo=https://github.com/Vencite/homescore
api=https://api.github.com/repos/Vencite/homescore
download() {
  curl -q --proto '=https' --proto-redir '=https' --fail --silent --show-error --location \
    --connect-timeout 10 --max-time 120 --max-filesize 67108864 "$1" -o "$2"
}
download "$api/releases/tags/$version" "$tmp/release.json" || fail 'Cannot read the official release metadata.'
jq -e --arg v "$version" '.tag_name==$v and .draft==false and .prerelease==false' "$tmp/release.json" >/dev/null ||
  fail 'Expected a published stable HomeScore release.'
asset_digest() {
  jq -er --arg name "$1" '[.assets[] | select(.name==$name and .state=="uploaded") | .digest] |
    select(length==1) | .[0] | select(type=="string" and test("^sha256:[a-f0-9]{64}$")) | ltrimstr("sha256:")' "$tmp/release.json"
}
verify_asset() {
  local expected
  expected=$(asset_digest "$1") || fail "Official SHA-256 metadata is missing for $1."
  [[ $(sha256sum -- "$2" | cut -d ' ' -f1) == "$expected" ]] || fail "SHA-256 mismatch for $1."
}
verify_asset install.sh "${BASH_SOURCE[0]}"
for asset in homescore-release.json homescore-updater-linux-amd64 homescore-install-support.tar.gz SHA256SUMS; do
  download "$repo/releases/download/$version/$asset" "$tmp/$asset" || fail "Could not download $asset."
  verify_asset "$asset" "$tmp/$asset"
done
for asset in homescore-release.json install.sh homescore-install-support.tar.gz homescore-updater-linux-amd64; do
  expected=$(asset_digest "$asset")
  [[ $(grep -Fxc "$expected  $asset" "$tmp/SHA256SUMS") == 1 ]] || fail "SHA256SUMS disagrees with official metadata for $asset."
done
download "$api/git/ref/tags/$version" "$tmp/tag.json" || fail 'Cannot resolve the official release tag.'
commit=$(jq -er '.object | select(.type=="commit") | .sha | select(test("^[a-f0-9]{40}$"))' "$tmp/tag.json")
digest=$(jq -er --arg v "$version" --arg s "$commit" '
  select(.format==1 and .version==$v and .commit==$s and .image=="ghcr.io/vencite/homescore" and
    .platforms==["linux/amd64"] and .minUpdater==1 and .migration=="sqlite-backup") |
  .digest | select(test("^sha256:[a-f0-9]{64}$"))' "$tmp/homescore-release.json") || fail 'Unsupported or inconsistent release manifest.'
ref=ghcr.io/vencite/homescore@$digest
mkdir "$tmp/support"
support=(install-updater.sh homescore-updater.service homescore-updater.timer tailscale-serve.sh)
if [[ $upgrade == true ]]; then support+=(updater-signature.sh activate-updater.sh); fi
for name in "${support[@]}"; do
  tar -xOzf "$tmp/homescore-install-support.tar.gz" "$name" > "$tmp/support/$name"
  [[ -s $tmp/support/$name ]] || fail "Missing installer support file $name."
done

chmod 0755 "$tmp/homescore-updater-linux-amd64"
if [[ $upgrade == true ]]; then
  [[ -f $state/image.json ]] || fail 'The app must already be managed by the host updater.'
  activation=$state/host-activation
  tools=$activation/tools
  if [[ ! -f $activation/pending.json ]]; then
    command -v openssl >/dev/null || fail 'OpenSSL with Ed25519 support is required.'
    key=/etc/homescore-updater-trust.pem
    [[ -f $key && ! -L $key && $(stat -c '%u:%a' -- "$key") =~ ^0:(400|444|600|644)$ ]] ||
      fail 'Provision the independently verified Ed25519 public key first.'
    for asset in homescore-updater.json homescore-updater.json.sig; do
      download "$repo/releases/download/$version/$asset" "$tmp/$asset" || fail "Could not download $asset."
      verify_asset "$asset" "$tmp/$asset"
    done
    signed=$tmp/homescore-updater.json
    [[ $(stat -c %s -- "$signed") -le 16384 && $(stat -c %s -- "$signed.sig") == 64 ]] ||
      fail 'Invalid host signature or metadata size.'
    openssl pkey -pubin -in "$key" -text -noout | grep -Fxq 'ED25519 Public-Key:' ||
      fail 'Expected an Ed25519 trust anchor.'
    openssl pkeyutl -verify -pubin -inkey "$key" -rawin -in "$signed" -sigfile "$signed.sig" >/dev/null ||
      fail 'The signature on the host release is untrusted.'
    [[ $(jq -er .release "$signed") == "$version" && $(jq -er .commit "$signed") == "$commit" ]] ||
      fail 'Signed updater metadata refers to another release.'
    for item in activate-updater.sh:activationSha256 updater-signature.sh:verifierSha256; do
      name=${item%:*}
      [[ $(sha256sum -- "$tmp/support/$name" | cut -d ' ' -f1) == "$(jq -er --arg key "${item#*:}" '.[$key]' "$signed")" ]] ||
        fail 'The host helper does not match the signed release.'
    done
    install -d -o 0 -g 0 -m 0700 "$activation" "$tools"
    install -o 0 -g 0 -m 0700 "$tmp/support/activate-updater.sh" "$tmp/support/updater-signature.sh" "$tools/"
  fi
  bash "$tools/activate-updater.sh" "$tmp" "$project" "$legacy"
  exit
fi
[[ $("$tmp/homescore-updater-linux-amd64" --version) == "$version $commit" ]] || fail 'Updater binary reports a different release identity.'

if [[ ! -f $state/image.json && ! -d $state/attach && $adopt == false ]]; then
  install -d -o 0 -g 0 -m 0700 "$directory"
  boot=$directory/compose.yaml
  marker=$directory/.homescore-install
  expected_marker="$project $version $port $timezone $auto $secure"
  if [[ -f $marker ]]; then
    [[ $(<"$marker") == "$expected_marker" ]] ||
      fail 'An unfinished fresh installation exists. Retry with its original version and options.'
  else
    for name in compose.yaml compose.yml docker-compose.yaml docker-compose.yml .env; do
      [[ ! -e $directory/$name && ! -L $directory/$name ]] || fail 'Existing Compose configuration found. Use --adopt.'
    done
    [[ -z $("${docker[@]}" ps -aq --filter "label=com.docker.compose.project=$project") ]] ||
      fail 'That Compose project already has a container. Use --adopt or choose another name.'
    [[ -z $("${docker[@]}" volume ls -q --filter "label=com.docker.compose.project=$project") ]] ||
      fail 'That Compose project already has persistent volumes. Review them before continuing.'
    listeners=$(ss -H -ltn "sport = :$port") || fail 'Could not check the local TCP port.'
    [[ -z $listeners ]] || fail "TCP port $port is already occupied."
    [[ -z $serve || $secure == true ]] || fail 'Use --https when requesting a Tailscale Service.'
    staged_marker=$(mktemp "$directory/.install-options.XXXXXX")
    printf '%s\n' "$expected_marker" > "$staged_marker"
    mv -T -- "$staged_marker" "$marker"
  fi
  # Settings contain only validated values and the verified digest, never credentials.
  cat > "$tmp/compose.yaml" <<YAML
services:
  homescore:
    image: $ref
    ports:
      - "127.0.0.1:$port:8080"
    environment:
      TZ: "$timezone"
      HOMESCORE_SECURE_COOKIES: "$secure"
    volumes:
      - data:/data
      - backups:/backups
    logging:
      driver: json-file
      options: {max-size: "10m", max-file: "3"}
    restart: unless-stopped
volumes:
  data:
  backups:
YAML
  if [[ -e $boot ]]; then
    cmp -s -- "$boot" "$tmp/compose.yaml" || fail 'The unfinished installation no longer matches its saved options.'
  else
    staged_compose=$(mktemp "$directory/.compose.XXXXXX")
    install -m 0600 "$tmp/compose.yaml" "$staged_compose"
    mv -T -- "$staged_compose" "$boot"
  fi
  mkdir "$tmp/anonymous"
  printf '{"auths":{"ghcr.io":{}}}\n' > "$tmp/anonymous/config.json"
  "${docker[@]}" --config "$tmp/anonymous" pull --platform linux/amd64 "$ref"
  "${docker[@]}" image inspect "$ref" | jq -e --arg v "$version" --arg s "$commit" --arg r "$ref" --arg source "$repo" '
    length == 1 and (.[0] | .Os=="linux" and .Architecture=="amd64" and
      (.RepoDigests | index($r)) != null and .Config.Labels["org.opencontainers.image.source"]==$source and
      .Config.Labels["org.opencontainers.image.version"]==$v and .Config.Labels["org.opencontainers.image.revision"]==$s)' >/dev/null ||
    fail 'The pulled image does not match the release identity.'
  "${docker[@]}" compose --project-directory "$directory" -p "$project" -f "$boot" up -d --no-build --pull never homescore
  install -d -o 0 -g 0 -m 0755 "$state/public"
  if [[ ! -f $state/public/status.json ]]; then
    jq -n '{protocol:1,auto:false}' > "$tmp/status.json"
    install -m 0644 "$tmp/status.json" "$state/public/status.json"
  fi
fi
if [[ ! -f $state/image.json ]]; then
  [[ -d $directory ]] || fail 'The adoption directory does not exist.'
  if [[ ! -d $state/attach ]]; then
    install -o 0 -g 0 -m 0755 "$tmp/homescore-updater-linux-amd64" /usr/local/sbin/homescore-updater
  fi
else
  [[ -x /usr/local/sbin/homescore-updater ]] || fail 'The existing managed updater binary is missing. Restore it from a verified backup.'
fi
bash "$tmp/support/install-updater.sh" "$directory" "$project"

frozen=("${docker[@]}" compose --project-directory "$state" -p "$project" -f "$state/compose.json" -f "$state/image.json")
container=$("${frozen[@]}" ps -q homescore)
queue() {
  local action=$1 enabled=${2:-null} id attempt phase request
  [[ ! -e $state/transaction.json ]] || fail 'An update started. Try again when it finishes.'
  id=$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')
  request=$(mktemp "$state/.installer-request.XXXXXX")
  jq -n --arg id "$id" --arg action "$action" --argjson enabled "$enabled" '
    {id:$id,action:$action} + (if $enabled==null then {} else {enabled:$enabled} end)
  ' > "$request"
  if ! ln -T -- "$request" "$state/inbox/request.json"; then
    rm -- "$request"
    fail 'The updater already has a request. Wait for it before retrying.'
  fi
  rm -- "$request"
  for attempt in {1..35}; do
    if [[ -f $state/public/status.json ]]; then
      phase=$(jq -r --arg id "$id" 'select(.operation.id==$id) | .operation.phase' "$state/public/status.json")
      case $phase in
        succeeded) return ;;
        failed|recovery-required) fail "Updater $action failed. See the systemd journal." ;;
      esac
    fi
    sleep 1
  done
  fail "Updater $action did not finish. Check the systemd journal."
}
for attempt in {1..30}; do
  if systemctl is-active --quiet homescore-updater.service &&
     [[ -f $state/public/heartbeat.json ]] &&
     (( $(date +%s) - $(stat -c '%Y' "$state/public/heartbeat.json") < 20 )) &&
     live=$("${docker[@]}" exec "$container" wget -T 2 -qO- http://127.0.0.1:8080/internal/ready 2>/dev/null); then
    break
  fi
  [[ $attempt != 30 ]] || fail 'Application readiness or updater heartbeat failed. Check the updater journal and retry.'
  sleep 1
done
queue check
jq -e --argjson live "$live" '.currentVersion==$live.version and .currentCommit==$live.commit and .checked!=null and (.checkError // "")==""' "$state/public/status.json" >/dev/null ||
  fail 'The checked release identity does not match the running app.'

if [[ -f $directory/.homescore-install && $adopt == false ]]; then
  jq -e --arg v "$version" --arg s "$commit" '.version==$v and .commit==$s' <<<"$live" >/dev/null ||
    fail 'The new application reports an unexpected release identity.'
  [[ $auto != on ]] || queue configure true
  rm -- "$directory/.homescore-install"
fi

if [[ -n $serve ]]; then
  command -v tailscale >/dev/null || fail 'HomeScore is local. Install and authenticate Tailscale before configuring Serve.'
  tailscale status --json | jq -e '.BackendState=="Running"' >/dev/null || fail 'Authenticate the existing Tailscale client first.'
  host_port=$("${frozen[@]}" port homescore 8080)
  [[ $host_port =~ ^127\.0\.0\.1:[1-9][0-9]{0,4}$ ]] || fail 'Tailscale requires a single IPv4 loopback binding.'
  "${docker[@]}" inspect "$container" --format '{{json .Config.Env}}' | jq -e 'index("HOMESCORE_SECURE_COOKIES=true") != null' >/dev/null ||
    fail 'Enable secure cookies in the existing HTTPS configuration before configuring Tailscale.'
  bash "$tmp/support/tailscale-serve.sh" "$serve" "$host_port"
fi
printf 'HomeScore %s is ready (%s). Manage it from the existing local or HTTPS proxy address.\n' "$(jq -r .version <<<"$live")" "$project"
