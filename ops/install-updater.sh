#!/usr/bin/env bash
set -euo pipefail
umask 077

fail() { printf '%s\n' "$*" >&2; exit 1; }
if [[ $EUID != 0 || $# != 2 || ! $2 =~ ^[a-z0-9][a-z0-9_-]{0,62}$ ]]; then
  echo 'Usage: sudo ./ops/install-updater.sh COMPOSE_DIRECTORY PROJECT' >&2
  exit 2
fi
units=$(cd -- "$(dirname -- "$0")" && pwd -P)
compose_dir=$(cd -- "$1" && pwd -P)
project=$2
state=/var/lib/homescore-updater
[[ $(uname -sm) == 'Linux x86_64' && -x /usr/bin/docker ]] || fail 'Linux amd64 and Docker Engine are required.'
[[ -x /usr/local/sbin/homescore-updater ]] || fail 'Install the verified updater binary first.'
docker=(/usr/bin/docker --host unix:///var/run/docker.sock)

install -d -o 0 -g 0 -m 0700 "$state"
exec 9>"$state/attach.lock"
flock -n 9 || fail 'Another installer is already running.'
[[ ! -e $state/transaction.json ]] || fail 'An update transaction exists. Recover it before installing.'
[[ ! -f $state/project || $(<"$state/project") == "$project" ]] || fail 'The updater already manages a different Compose project.'
tmp=$(mktemp -d "$state/install.XXXXXX")
trap 'rm -rf -- "$tmp"' EXIT

if [[ ! -f $state/image.json && ! -d $state/attach ]]; then
  [[ ! -f $state/compose.json ]] || fail 'Incomplete updater configuration. See the installation recovery instructions.'
  paths=()
  for name in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do
    [[ ! -f $compose_dir/$name ]] || paths+=("$compose_dir/$name")
  done
  [[ ${#paths[@]} == 1 ]] || fail 'Expected exactly one Compose file in the install directory.'
  compose=("${docker[@]}" compose --project-directory "$compose_dir" -f "${paths[0]}" -p "$project")
  container=$("${compose[@]}" ps -q homescore)
  [[ $container =~ ^[a-f0-9]{12,64}$ ]] || fail 'Start exactly one existing HomeScore service before attaching the updater.'
  "${docker[@]}" inspect "$container" > "$tmp/container.json"
  [[ $(jq -er '.[0].Config.Labels["com.docker.compose.project.working_dir"]' "$tmp/container.json") == "$compose_dir" &&
     $(jq -er '.[0].Config.Labels["com.docker.compose.project.config_files"]' "$tmp/container.json") == "${paths[0]}" ]] ||
    fail 'The running project uses another directory, Compose file or override.'
  for config in "${paths[0]}" "$compose_dir/.env"; do
    [[ -e $config || -L $config ]] || continue
    [[ -f $config && ! -L $config ]] || fail 'The Compose file and .env must be regular files.'
    read -r owner mode < <(stat -c '%u %a' -- "$config")
    [[ $owner == 0 ]] || fail 'The Compose file and .env must be root-owned.'
    (( (8#$mode & 022) == 0 )) || fail 'The Compose file and .env must not be writable by other users.'
  done
  config_hash=$("${compose[@]}" config --hash homescore)
  [[ $config_hash == "homescore $(jq -er '.[0].Config.Labels["com.docker.compose.config-hash"]' "$tmp/container.json")" ]] ||
    fail 'The Compose file or environment differs from the running container. Reconcile it before adoption.'
  "${compose[@]}" config --format json > "$tmp/original.json"
  jq -e --arg p "$project" '
    length == 1 and
    (.[0] | .Config.User == "65532:65532" and .Config.Labels["com.docker.compose.project"] == $p
      and .Config.Labels["com.docker.compose.service"] == "homescore"
      and (.Mounts | length) == 2
      and ([.Mounts[] | select(.Destination == "/data" and .Type == "volume" and .RW)] | length) == 1
      and ([.Mounts[] | select(.Destination == "/backups" and (.Type == "volume" or .Type == "bind") and .RW)] | length) == 1)
  ' "$tmp/container.json" >/dev/null || fail 'Unsupported runtime user or persistent mounts.'
  data=$(jq -er '.[0].Mounts[] | select(.Destination == "/data").Name' "$tmp/container.json")
  back=$(jq -er '.[0].Mounts[] | select(.Destination == "/backups") | .Name // .Source' "$tmp/container.json")
  jq -e --arg state "$state" --arg data "$data" --arg back "$back" '
    . as $compose | .services.homescore as $svc |
    select((.services | keys) == ["homescore"] and
      ($svc.volumes | length) == 2 and ($svc.privileged // false | not) and ($svc.user // "65532:65532") == "65532:65532"
      and (($svc.cap_add // []) | length) == 0 and ($svc.network_mode // "") == ""
      and ($svc.entrypoint // null) == null and ($svc.command // null) == null
      and (($svc.secrets // []) | length) == 0 and (($svc.configs // []) | length) == 0
      and ($svc.environment.HOMESCORE_DATA_DIR // "/data") == "/data"
      and ($svc.environment.HOMESCORE_BACKUP_DIR // "/backups") == "/backups"
      and ($svc.environment.HOMESCORE_PORT // "8080") == "8080") |
    select(any($svc.volumes[]; .target == "/data" and .type == "volume" and $compose.volumes[.source].name == $data)) |
    select(any($svc.volumes[]; .target == "/backups" and ((.type == "volume" and $compose.volumes[.source].name == $back) or (.type == "bind" and .source == $back)))) |
    del(.services.homescore.build, .services.homescore.pull_policy, .services.homescore.env_file) |
    .services.homescore.image = "homescore-bootstrap:local" |
    .services.homescore.volumes += [
      {type:"bind", source:($state+"/public"), target:"/updates/public", read_only:true, bind:{create_host_path:false}},
      {type:"bind", source:($state+"/inbox"), target:"/updates/inbox", bind:{create_host_path:false}}
    ] |
    walk(if type == "string" then gsub("\\$"; "$$") else . end)
  ' "$tmp/original.json" > "$tmp/deployment.json" || fail 'The saved configuration differs from the supported running deployment.'
  image=$(jq -er '.[0].Image' "$tmp/container.json")
  [[ $image =~ ^sha256:[a-f0-9]{64}$ ]] || fail 'Cannot identify the running image.'
  # Freeze the running image, even if a mutable tag has since been pulled.
  ref=$(jq -er '.[0].Config.Image' "$tmp/container.json")
  if [[ ! $ref =~ ^ghcr\.io/vencite/homescore@sha256:[a-f0-9]{64}$ ]]; then
    "${docker[@]}" image inspect "$image" > "$tmp/image-inspect.json"
    ref=$(jq -r '[.[0].RepoDigests[]? | select(test("^ghcr\\.io/vencite/homescore@sha256:[a-f0-9]{64}$"))] | first // empty' "$tmp/image-inspect.json")
    if [[ -z $ref ]]; then
      ref="homescore-bootstrap:${image#sha256:}"
      "${docker[@]}" image tag "$image" "$ref"
    fi
  fi
  [[ $("${docker[@]}" image inspect --format '{{.Id}}' "$ref") == "$image" ]] || fail 'Image pin does not match the running container.'
  ready=$("${docker[@]}" exec "$container" wget -T 3 -qO- http://127.0.0.1:8080/internal/ready)
  jq -e '(.version|test("^v?0\\.2\\.0(-dev.*)?$|^v[0-9]+\\.[0-9]+\\.[0-9]+$")) and (.version != "v0.1.0") and (.commit|type=="string")' <<<"$ready" >/dev/null ||
    fail 'This installation does not expose a compatible SQLite application. Follow the legacy migration guide.'
  install -d -o 0 -g 0 -m 0755 "$state/public"
  install -d -o 65532 -g 65532 -m 0700 "$state/inbox"
  jq -n --arg ref "$ref" '{services:{homescore:{image:$ref}}}' > "$tmp/image.json"
  frozen=("${docker[@]}" compose --project-directory "$state" -p "$project" -f "$tmp/deployment.json" -f "$tmp/image.json")
  "${frozen[@]}" config --quiet
  backup=$("${docker[@]}" exec "$container" homescore maintenance backup pre-update) ||
    fail 'Verified backup did not complete. Inspect the backups and retry before recreating the app.'
  printf 'Verified backup %s.\n' "$backup"
  mkdir "$tmp/attach"
  printf '%s\n' "$project" > "$tmp/attach/project"
  install -m 0600 "$tmp/deployment.json" "$tmp/attach/compose.json"
  install -m 0600 "$tmp/image.json" "$tmp/attach/image.json"
  jq -n --arg id "$backup" --argjson ready "$ready" '{id:$id,ready:$ready}' > "$tmp/attach/backup.json"
  mv -T -- "$tmp/attach" "$state/attach"
fi

if [[ -d $state/attach ]]; then
  stage=$state/attach
  [[ $(<"$stage/project") == "$project" ]] || fail 'An unfinished attachment is for another project.'
  backup=$(jq -er .id "$stage/backup.json")
  ready=$(jq -ec .ready "$stage/backup.json")
  frozen=("${docker[@]}" compose --project-directory "$state" -p "$project" -f "$stage/compose.json" -f "$stage/image.json")
  if ! "${frozen[@]}" up -d --no-deps --no-build --pull never homescore; then
    fail "Recreation failed. Keep backup $backup and retry, or use the recovery instructions."
  fi
  new_container=$("${frozen[@]}" ps -q homescore)
  for attempt in {1..30}; do
    if live=$("${docker[@]}" exec "$new_container" wget -T 2 -qO- http://127.0.0.1:8080/internal/ready 2>/dev/null) &&
       jq -e --argjson before "$ready" '.version == $before.version and .commit == $before.commit' <<<"$live" >/dev/null; then
      break
    fi
    [[ $attempt != 30 ]] || fail "Readiness failed. Keep backup $backup and consult recovery instructions."
    sleep 1
  done
  for name in project compose.json image.json; do
    install -m 0600 "$stage/$name" "$tmp/$name.final"
    mv -T -- "$tmp/$name.final" "$state/$name"
  done
  mv -T -- "$stage" "$tmp/completed-attachment"
  "${docker[@]}" exec "$new_container" homescore maintenance unpin "$backup"
fi

if systemctl is-active --quiet homescore-updater.service; then
  exit 0
fi
for name in service timer; do
  install -o 0 -g 0 -m 0644 "$units/homescore-updater.$name" /etc/systemd/system/
done
printf 'COMPOSE_PROJECT=%s\n' "$project" > "$tmp/unit.env"
install -o 0 -g 0 -m 0600 "$tmp/unit.env" /etc/homescore-updater
systemctl daemon-reload
systemctl enable --now homescore-updater.timer
systemctl start homescore-updater.service
