#!/usr/bin/env bash
set -euo pipefail

if [[ $EUID != 0 || $# != 2 || ! $2 =~ ^[a-z0-9][a-z0-9_-]{0,62}$ ]]; then
  echo 'Użycie: sudo ./ops/install-updater.sh /ścieżka/do/instalacji-compose PROJEKT' >&2
  exit 2
fi
source_repo=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
compose_dir=$(cd -- "$1" && pwd -P)
project=$2
state=/var/lib/homescore-updater
[[ $(uname -sm) == 'Linux x86_64' && -x /usr/bin/docker ]]
[[ -x /usr/local/sbin/homescore-updater ]] || { echo "Najpierw zainstaluj binarium updatera zgodnie z docs/UPDATES.md." >&2; exit 1; }
docker=(/usr/bin/docker --host unix:///var/run/docker.sock)
compose=("${docker[@]}" compose --project-directory "$compose_dir" -f "$compose_dir/docker-compose.yml" -p "$project")

install -d -o 0 -g 0 -m 0700 "$state"
install -d -o 0 -g 0 -m 0755 "$state/public"
install -d -o 65532 -g 65532 -m 0700 "$state/inbox"
if [[ -f $state/project && $(<"$state/project") != "$project" ]]; then
  echo 'Updater został skonfigurowany dla innego projektu Compose.' >&2
  exit 1
fi
for file in github-token ghcr-user ghcr-token; do
  [[ -f $state/$file && ! -L $state/$file && $(stat -c '%u:%a' "$state/$file") == 0:600 ]] || {
    echo "Wymagany plik $state/$file (root, 0600)." >&2; exit 1;
  }
done

tmp=$(mktemp -d "$state/install.XXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
if [[ ! -f $state/compose.json ]]; then
  container=$("${compose[@]}" ps -q homescore)
  [[ $container =~ ^[a-f0-9]{12,64}$ ]] || { echo 'Uruchom istniejący serwis HomeScore przed instalacją updatera.' >&2; exit 1; }
  "${docker[@]}" inspect "$container" > "$tmp/container.json"
  "${compose[@]}" config --format json > "$tmp/original.json"
  jq -e --arg p "$project" '
    length == 1 and
    (.[0] | .Config.User == "65532:65532" and .Config.Labels["com.docker.compose.project"] == $p
      and .Config.Labels["com.docker.compose.service"] == "homescore"
      and ([.Mounts[] | select(.Destination == "/data" and .Type == "volume")] | length) == 1
      and ([.Mounts[] | select(.Destination == "/backups" and (.Type == "volume" or .Type == "bind"))] | length) == 1)
  ' "$tmp/container.json" >/dev/null
  data=$(jq -er '.[0].Mounts[] | select(.Destination == "/data").Name' "$tmp/container.json")
  back=$(jq -er '.[0].Mounts[] | select(.Destination == "/backups") | .Name // .Source' "$tmp/container.json")
  jq -e --arg state "$state" --arg data "$data" --arg back "$back" '
    . as $compose | .services.homescore as $svc |
    select(($svc.volumes | length) == 2 and ($svc.privileged // false | not) and ($svc.user // "65532:65532") == "65532:65532"
      and ($svc.entrypoint // null) == null and ($svc.command // null) == null
      and ($svc.environment.HOMESCORE_DATA_DIR // "/data") == "/data"
      and ($svc.environment.HOMESCORE_BACKUP_DIR // "/backups") == "/backups"
      and ($svc.environment.HOMESCORE_PORT // "8080") == "8080") |
    select(any($svc.volumes[]; .target == "/data" and .type == "volume" and $compose.volumes[.source].name == $data)) |
    select(any($svc.volumes[]; .target == "/backups" and ((.type == "volume" and $compose.volumes[.source].name == $back) or (.type == "bind" and .source == $back)))) |
    .services |= {homescore} |
    del(.services.homescore.build, .services.homescore.pull_policy) |
    .services.homescore.image = "homescore-bootstrap:local" |
    .services.homescore.volumes += [
      {type:"bind", source:($state+"/public"), target:"/updates/public", read_only:true, bind:{create_host_path:false}},
      {type:"bind", source:($state+"/inbox"), target:"/updates/inbox", bind:{create_host_path:false}}
    ] |
    walk(if type == "string" then gsub("\\$"; "$$") else . end)
  ' "$tmp/original.json" > "$tmp/deployment.json"
  "${docker[@]}" compose --project-directory "$state" -p "$project" -f "$tmp/deployment.json" config >/dev/null
  printf '%s\n' "$project" > "$tmp/project"
  install -m 0600 "$tmp/project" "$state/project"
  install -m 0600 "$tmp/deployment.json" "$state/compose.json"
fi

# Attach the two updater mounts to the same image on first installation.
if [[ ! -f $state/image.json && ! -e $state/transaction.json ]]; then
  container=$("${compose[@]}" ps -q homescore)
  [[ $container =~ ^[a-f0-9]{12,64}$ ]]
  image=$("${docker[@]}" inspect "$container" --format '{{.Image}}')
  ref=$("${docker[@]}" inspect "$container" --format '{{.Config.Image}}')
  if [[ ! $ref =~ ^ghcr\.io/vencite/homescore@sha256:[a-f0-9]{64}$ ]]; then
    ref="homescore-bootstrap:$project"
    "${docker[@]}" image tag "$image" "$ref"
  fi
  "${docker[@]}" exec "$container" homescore maintenance lock homescore version >/dev/null
  jq -n --arg ref "$ref" '{services:{homescore:{image:$ref}}}' > "$tmp/image.json"
  "${docker[@]}" compose --project-directory "$state" -p "$project" -f "$state/compose.json" -f "$tmp/image.json" \
    up -d --no-deps --no-build --pull never homescore
  install -m 0600 "$tmp/image.json" "$state/image.json"
fi

install -o 0 -g 0 -m 0644 "$source_repo/ops/homescore-updater.service" /etc/systemd/system/
install -o 0 -g 0 -m 0644 "$source_repo/ops/homescore-updater.timer" /etc/systemd/system/
printf 'COMPOSE_PROJECT=%s\n' "$project" > "$tmp/unit.env"
install -o 0 -g 0 -m 0600 "$tmp/unit.env" /etc/homescore-updater
systemctl daemon-reload
systemctl enable --now homescore-updater.timer
systemctl start homescore-updater.service
