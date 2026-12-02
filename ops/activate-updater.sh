#!/usr/bin/env bash
# Privileged changes are limited to the configured updater binary and its own private state.
set -euo pipefail
umask 077
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ $# == 3 && $EUID == 0 ]] || fail 'Use the verified HomeScore installer to activate the updater.'
assets=$1 project=$2 legacy=$3
[[ $project =~ ^[a-z0-9][a-z0-9_-]{0,62}$ ]] || fail 'Invalid Compose project.'
root=/var/lib/homescore-updater
key=/etc/homescore-updater-trust.pem
binary=/usr/local/sbin/homescore-updater
stage=$root/host-activation
pending=$stage/pending.json
unit=homescore-updater.service
timer=homescore-updater.timer
compose=(/usr/bin/docker --host unix:///var/run/docker.sock compose --project-directory "$root" -p "$project" -f "$root/compose.json" -f "$root/image.json")

[[ $(<"$root/project") == "$project" && -f $root/compose.json && -f $root/image.json ]] || fail 'Expected an existing managed HomeScore installation.'
[[ -f $binary && ! -L $binary && $(stat -c '%u:%a' -- "$binary") == 0:755 ]] || fail 'Unexpected existing updater binary ownership or permissions.'
install -d -o 0 -g 0 -m 0700 "$stage"
exec 9>"$stage/lock"
flock -n 9 || fail 'Another updater activation is in progress.'
if systemctl is-active --quiet "$unit" || systemctl is-active --quiet "$timer"; then
  fail 'Wait until application updates are idle, then stop the updater service and timer before activation.'
fi
exec 8>"$root/worker.lock"
flock -n 8 || fail 'The updater worker is still running.'
[[ ! -e $root/transaction.json && ! -e $root/public/maintenance && ! -e $root/inbox/request.json ]] ||
  fail 'An application update must finish or be recovered before activation.'

identity() {
  local container
  container=$("${compose[@]}" ps -q homescore)
  [[ $container =~ ^[a-f0-9]{12,64}$ ]]
  local ready
  ready=$(/usr/bin/docker --host unix:///var/run/docker.sock exec "$container" wget -T 2 -qO- http://127.0.0.1:8080/internal/ready)
  jq -e '(.version|test("^v[0-9]+\\.[0-9]+\\.[0-9]+$")) and (.commit|test("^[a-f0-9]{40}$"))' <<<"$ready" >/dev/null || return 1
  /usr/bin/docker --host unix:///var/run/docker.sock inspect "$container" |
    jq -ce --argjson ready "$ready" 'select(length==1) | .[0] | select(.State.Running) |
      {image:.Image, ports:.HostConfig.PortBindings, $ready,
       mounts:[.Mounts[] | [.Destination,.Name,.Source,.RW]] | sort}'

}
replace_binary() {
  local prepared
  prepared=$(mktemp /usr/local/sbin/.homescore-updater.XXXXXX)
  install -o 0 -g 0 -m 0755 "$1" "$prepared"
  sync -f "$prepared"
  mv -fT -- "$prepared" "$binary"
  sync -f /usr/local/sbin
}
start_timer() {
  if systemctl is-enabled --quiet "$timer"; then systemctl start "$timer"; fi
}
rollback() {
  [[ -f $stage/previous && -f $pending ]] || fail 'The saved previous updater is missing. Restore it from trusted backup.'
  local expected before started pid restored_version stable_pid='' legacy_previous=false verified=false
  expected=$(jq -er .previous "$pending")
  before=$(jq -ec '.deployment' "$pending")
  [[ $(identity) == "$before" ]] || fail 'The application deployment has changed since activation began.'
  replace_binary "$stage/previous"
  flock -u 8
  rm -f -- "$root/worker-start.json" "$root/public/heartbeat.json"
  started=$(date +%s)
  systemctl start "$unit" || fail "Rollback could not restart the previous updater. Keep $stage and inspect the journal."
  cmp -s -- "$binary" "$stage/previous" || fail 'The restored executable differs from the saved binary.'
  if restored_version=$("$binary" --updater-version 2>/dev/null); then
    [[ $restored_version == "$expected" ]] || fail 'Restored updater identity does not match the saved version.'
  else
    [[ $expected == 0.2.0 ]] || fail 'Could not identify the restored updater.'
    legacy_previous=true
  fi
  for _ in {1..20}; do
    pid=$(systemctl show --property MainPID --value "$unit")
    if systemctl is-active --quiet "$unit" && [[ $pid =~ ^[1-9][0-9]*$ && -s $root/public/heartbeat.json &&
         $(stat -c '%Y' "$root/public/heartbeat.json") -ge $started ]] &&
       { [[ $legacy_previous == true ]] || jq -e --arg version "$expected" --argjson pid "$pid" '.version==$version and .pid==$pid and .protocol==1' "$root/worker-start.json" >/dev/null 2>&1; } &&
       [[ $(identity) == "$before" ]]; then
      if [[ $stable_pid == "$pid" ]]; then verified=true; break; fi
      stable_pid=$pid
    else
      stable_pid=''
    fi
    sleep 1
  done
  [[ $verified == true ]] || fail "Could not verify the previous updater after restart. Keep $stage and inspect the journal."
  rm -- "$pending"
  sync -f "$stage"
  printf '%s\n' 'Restored the previous updater binary.' >&2
  start_timer
}

if [[ -f $pending ]]; then
  rollback
  printf '%s\n' 'Recovered an interrupted activation. Review the systemd journal before attempting another upgrade.'
  exit 0
fi
[[ -f $key && ! -L $key && $(stat -c '%u:%a' -- "$key") =~ ^0:(400|444|600|644)$ ]] ||
  fail 'Provision the independently verified Ed25519 public key at /etc/homescore-updater-trust.pem first.'
if ! installed=$("$binary" --updater-version 2>/dev/null); then
  [[ $legacy == true && ! -f $stage/last-success.json ]] ||
    fail 'Cannot identify the installed updater. Use --legacy-updater only for the original v0.2.0 binary.'
  installed=0.2.0
fi
if [[ -f $stage/last-success.json && $(jq -er .target "$stage/last-success.json") != "$installed" ]]; then
  fail 'The installed binary differs from the last successful activation.'
fi
metadata=$assets/homescore-updater.json
candidate=$assets/homescore-updater-linux-amd64
next=$(bash "$(dirname -- "$0")/updater-signature.sh" "$metadata" "$metadata.sig" "$candidate" "$key" "$installed")
release=$(jq -er .release "$metadata")
commit=$(jq -er .commit "$metadata")
[[ $("$candidate" --version) == "$release $commit" && $("$candidate" --updater-version) == "$next" ]] ||
  fail 'The signed binary identity disagrees with its metadata.'
before=$(identity) || fail 'Cannot identify the running HomeScore deployment.'
app=$(jq -er .ready.version <<<"$before")
minimum=$(jq -er .minAppVersion "$metadata")
[[ $(printf '%s\n%s\n' "${app#v}" "${minimum#v}" | LC_ALL=C sort -V | tail -1) == "${app#v}" ]] ||
  fail 'The running application is older than the supported host protocol.'

install -o 0 -g 0 -m 0700 "$binary" "$stage/previous"
jq -n --arg previous "$installed" --arg target "$next" --argjson deployment "$before" '{previous:$previous,target:$target,$deployment}' > "$stage/pending.tmp"
sync -f "$stage"
mv -T -- "$stage/pending.tmp" "$pending"
sync -f "$stage"
replace_binary "$candidate"
rm -f -- "$root/worker-start.json" "$root/public/heartbeat.json"
started=$(date +%s)
flock -u 8
if systemctl start "$unit"; then
  for _ in {1..25}; do
    pid=$(systemctl show --property MainPID --value "$unit")
    if [[ $pid =~ ^[1-9][0-9]*$ && -f $root/public/heartbeat.json && $(stat -c '%Y' "$root/public/heartbeat.json") -ge $started ]] &&
       jq -e --arg version "$next" --argjson pid "$pid" '.version==$version and .pid==$pid and .protocol==1' "$root/worker-start.json" >/dev/null 2>&1 &&
       [[ $(identity) == "$before" ]]; then
      mv -fT -- "$pending" "$stage/last-success.json"
      sync -f "$stage"
      printf 'Host updater %s activated.\n' "$next"
      start_timer
      exit 0
    fi
    sleep 1
  done
fi
systemctl stop "$unit" || fail "Could not stop the candidate; activation is still pending in $stage."
flock -n 8 || fail "Candidate still holds the updater lock. Recover using $stage."
rollback
exit 1
