# Operate HomeScore

Use this guide to install HomeScore, configure access and storage, and
maintain or recover an instance.

## Deployment

- **Source build.** Follow the [quick start](../README.md#quick-start) to run the included Compose service.
- **Development.** Run the Go server and Vite with a separate database. See the [development guide](DEVELOPMENT.md).
- **Released image.** Check [Releases](https://github.com/Vencite/homescore/releases) for a compatible stable release with a `homescore-release.json` manifest. For an eligible Compose instance, follow [host updater installation](#one-time-migration-from-build-). Keep the source deployment if a compatible release is unavailable.

### Configure Compose

Use [`.env.example`](../.env.example) as the template for a private `.env`
beside [`docker-compose.yml`](../docker-compose.yml). Validate configuration
with `docker compose config --quiet` before starting or recreating the service.
The default address is `127.0.0.1:8080`. Set `HOMESCORE_PORT` to change the host
port and `TZ` to change the timezone used for scoring dates and backups.
The default timezone is `Europe/Warsaw`.

The `homescore-data` volume holds `/data/homescore.sqlite` across container
replacement. Keep the Compose project name to reuse it. **Running
`docker compose down -v` removes the project's named volumes**, including
the database and any backups stored in a project volume.

### Give household members access

Complete first-run setup locally before sharing the address. For other
devices, use a private HTTPS address on your LAN or private network.
Terminate TLS at a reverse proxy, keep the direct HTTP port private and set
`HOMESCORE_SECURE_COOKIES=true` before exposing the HTTPS address. The UI
and API use the same origin. Use the configured HTTPS address for sign-in and
API requests.

On Android, use the browser's install option. In iOS Safari, choose
**Share → Add to Home Screen**. HomeScore needs a connection to the server.

Each member can turn on push notifications per device in
**Settings → Notifications**. They need the HTTPS address and, on iPhone,
iOS 16.4 or later with the app opened from the Home Screen. The server needs
outbound HTTPS to the browser vendor's push service, such as
`web.push.apple.com` or `fcm.googleapis.com`. A private address is enough
because devices receive notifications from that service. Contents are encrypted.

Keep any legacy `pocketbase/pb_data/` and other PocketBase files. The SQLite service needs a separate import for that format.

## Backups and restore

Owners manage the schedule and retention and see saved backups under **Settings → Backups**. Use **Create backup** or download an existing ZIP. Downloading reuses the saved copy. The unencrypted ZIP contains private data, password hashes and session data. Restrict access to it.

HomeScore backs up daily at **03:00 in the instance timezone** by default. After downtime it catches up at most the latest missed run. It keeps 14 daily, 5 manual and 3 pre-update backups, with a 1 GiB total budget and 64 MiB free-space reserve. Settings let you change the limits and time or disable the schedule. HomeScore reports an error if the last verified backup and pinned backups prevent it from meeting the budget. Allow space for database files, metadata and the temporary copy.

### Backup storage

Compose mounts `homescore-backups` at `/backups`. To use a separate drive, set `HOMESCORE_BACKUP_VOLUME` to a private absolute path. On Linux:

```bash
sudo install -d -m 700 -o 65532 -g 65532 /mnt/backup-disk/homescore
HOMESCORE_BACKUP_VOLUME=/mnt/backup-disk/homescore docker compose up -d --build
```

Changing the location leaves existing backups and settings in the previous volume. Keep a verified copy off-host in case the database drive fails. Outside Compose, `HOMESCORE_BACKUP_DIR` names a private directory outside the data directory. Its parent must exist. The default appends `-backups` to the data path.

### Restore to a fresh instance

Stop household and integration writes before taking the final backup.
Download the ZIP to a private directory and retain the original data volume
through verification and cutover.

Run from the original Compose directory. Set `backup` to the ZIP path and
use an unused project name. The example creates separate project-scoped
data and backup volumes. For the stop command, use the original project name
if the instance was started with `-p`. If the host updater manages the instance,
[pause it](#operation-and-recovery) after any active operation and
use its frozen Compose configuration to stop the original service.

```bash
backup=/path/to/homescore-backup-20261202-030000.zip
HOMESCORE_BACKUP_VOLUME=homescore-backups docker compose -p homescore-restored run --rm --no-deps --build -T homescore restore - < "$backup"
docker compose stop homescore
HOMESCORE_BACKUP_VOLUME=homescore-backups docker compose -p homescore-restored up -d
```

The CLI accepts a ZIP path or `-` for standard input. It validates archive format, SHA-256, SQLite integrity and migration compatibility before making the database active. The uncompressed database limit is 4 GiB. Passing a ZIP path avoids making a temporary copy of the archive. The CLI also accepts earlier SQLite files and verifies their integrity and schema without a manifest. Manual restore invalidates sessions and API tokens.

The ZIP includes the catalogue, completions, scores, accounts, avatars and household settings in SQLite. Retain private instance configuration separately, including `.env`, the timezone, HTTPS settings and mounts. The backup directory holds schedule and retention settings in `settings.json`. Reconfigure them or copy that file during downtime with mode 0600. Before switching traffic, sign in and check the catalogue, history, scores, members and settings. If needed, stop the restored instance and restart the original project with its volume.

### CLI backup and diagnostics

```bash
docker compose exec -T homescore homescore maintenance backup manual
docker compose exec -T homescore homescore maintenance backup pre-update
docker compose exec -T homescore homescore maintenance unpin ID
```

Managed backup prints its ID to stdout and operation details to stderr. Codes are `0` for success, `1` for failure, `2` for usage errors and `3` when the lock is busy. Code `1` can still come with an ID if the verified backup succeeded and a later status or retention step failed. The updater should then halt and check that backup. Backup type `pre-update` pins the copy when published. Run `maintenance unpin ID` after the update or rollback. The ID names `ID/homescore.sqlite` and `ID/manifest.json` in the backup directory.

`maintenance update-event STAGE` records `started`, `succeeded`, `failed` or `rolled-back` in the shared log. HomeScore keeps up to 100 redacted events for 30 days in the data volume. Owners can download the log under **Settings → Diagnostics**. Use `docker compose logs homescore` for process logs, which rotate across three 10 MB files.

The older command `homescore backup DESTINATION` still exports a consistent and verified SQLite file to the specified path. It operates outside the managed list and retention.

## Host updates and releases

A released installation uses a public Linux amd64 image pinned as `ghcr.io/vencite/homescore@sha256:…`. The updater runs as a systemd service on a host with local Docker Engine and Compose v2. The backend runs as UID/GID 65532. Docker access is equivalent to root access, so root owns the trusted updater, units and frozen Compose configuration. The app has two updater mounts, one for read-only status and one for the request queue. The host code defines paths, the repository and Docker arguments. Limit host updater logs separately.

### Install from an official release

Use Linux amd64 with rootful Docker Engine on `/var/run/docker.sock`,
Compose v2 and systemd. The installer also needs Bash, `curl`, `jq`,
`tar`, `sha256sum`, `flock`, and `ss` (from `iproute2` on Debian).
Debian LXC must already run Docker and systemd. Use an official stable
release that lists all installer assets. Earlier image-only releases still
use the [Compose quick start](../README.md#quick-start).

In a private working directory, set `version` to an exact tag from
[HomeScore Releases](https://github.com/Vencite/homescore/releases).
Download and verify the script as your regular user before reading and
executing it as root.

```bash
read -r -p 'Official stable tag: ' version
[[ $version =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 2
repo=https://github.com/Vencite/homescore
curl -qfsSL --proto '=https' --proto-redir '=https' "$repo/releases/download/$version/install.sh" -o install.sh &&
  expected=$(curl -qfsS --proto '=https' "https://api.github.com/repos/Vencite/homescore/releases/tags/$version" |
    jq -er --arg tag "$version" 'select(.tag_name==$tag and .draft==false and .prerelease==false) |
      [.assets[] | select(.name=="install.sh" and .state=="uploaded") | .digest] |
      select(length==1) | .[0] | select(test("^sha256:[a-f0-9]{64}$")) | ltrimstr("sha256:")') &&
  printf '%s  install.sh
' "$expected" | sha256sum --strict -c -
```

Continue only after `install.sh: OK`. Review the downloaded source,
then run `sudo bash ./install.sh --version "$version"`. Add `--yes`
for automation. The default listens on `127.0.0.1:8080`, installs to
`/srv/homescore`, uses project `homescore` and timezone `Europe/Warsaw`,
and leaves automatic installation off. Automatic checks and backups are
available. Set `--directory`, `--project`, `--port`, `--timezone`
or `--auto on` on a fresh install. Exit codes are 0 for success, 1 for
an operational failure and 2 for invalid usage. Create the first household
account yourself in a browser.

Use `--https` when putting a new installation behind an HTTPS reverse
proxy. Secure cookies require clients to reach it over HTTPS. Local HTTP
setup is available on installations without that flag. To use a preinstalled,
authenticated Tailscale client, add `--https --tailscale SERVICE` for fresh
installation or `--tailscale SERVICE` for an existing HTTPS configuration.
The installer targets the named Tailscale Service and reports if its host
still needs approval. An existing service configuration is preserved.
[Tailscale Services](https://tailscale.com/docs/features/tailscale-services)

GitHub release metadata obtained over HTTPS is the trust anchor for this
installation. SHA-256 checks detect corruption and inconsistency. A
compromised repository or release publisher can replace artifacts and their
checksums together. The installer also checks the release tag commit, OCI
digest, Linux amd64 platform, source and build labels, and updater binary
identity. A reviewed official release has five assets, `install.sh`,
`homescore-updater-linux-amd64`, `homescore-install-support.tar.gz`,
`homescore-release.json`, and `SHA256SUMS`.

### Adopt an existing SQLite deployment

Start from the currently running v0.2.0 or later Compose deployment. Save
a separate verified backup and review the original Compose file and its
environment. The directory, Compose file and `.env` must be root-owned and
protected against writes by other users. Run the verified installer:

```bash
sudo bash ./install.sh --version "$version" --adopt --directory /srv/homescore
```

The installer detects the running project from its Compose labels. Supply
`--project` if needed. The supported layout is one HomeScore service in one
Compose file, with a named data volume and a separate named backup volume or
bind. Both standard Compose filenames work. The original configuration and
environment must match the running service. The installer keeps the active
image, mounts, ports, network and environment, creates a verified pinned
backup, and attaches the existing updater. Reruns preserve managed
settings. Use the existing reverse proxy address. PostgreSQL and PocketBase
layouts are outside this SQLite adoption path.

For an interrupted new installation, retry the same verified installer with
the original version, directory, project and options. For an interrupted
attachment, the root-only `/var/lib/homescore-updater/attach/` retains the
pinned image, frozen Compose config and backup reference. Retry once the
reported fault is resolved. If you need the original service first, stop the
updater after confirming there is no update transaction, then start the
original Compose configuration with the exact image from `attach/image.json`
as an override. For example, with `compose.yaml` and project `homescore`:

```bash
sudo docker compose --project-directory /srv/homescore -p homescore \
  -f /srv/homescore/compose.yaml -f /var/lib/homescore-updater/attach/image.json \
  up -d --no-deps --no-build --pull never homescore
```

Keep the backup and both volume IDs. Any restore of SQLite is
a separate recovery operation. Use the source-build procedure below only for
trusted source deployments.

### One-time migration from `build: .`

The host needs Linux amd64, rootful Docker at `/var/run/docker.sock`, Compose v2, systemd and `jq`. Use the current Compose directory and the **same project name** shown by `docker compose ls`. The running container must support verified backups. Save a separate ZIP and configuration on trusted storage before installation. For a customized Compose installation, check the port, timezone, environment and mount IDs first. The installer supports one instance with a named `/data` volume and a separate named volume or directory for `/backups`.

1. Review and build the trusted checkout on Linux amd64 with the Go toolchain listed in [local setup](DEVELOPMENT.md#local-setup). Install the binary as root.

   ```bash
   (cd backend && CGO_ENABLED=0 go build -trimpath -o /tmp/homescore-updater ./cmd/homescore-updater)
   sudo install -o root -g root -m 0755 /tmp/homescore-updater /usr/local/sbin/homescore-updater
   sudo install -d -o root -g root -m 0700 /var/lib/homescore-updater
   ```

2. Connect the updater. Its first installation recreates the container with the **same** image and two updater directories. Scheduled checks start immediately and automatic installation starts enabled. The Updates screen appears in releases containing this code.

   ```bash
   docker compose ls
   sudo ./ops/install-updater.sh /srv/homescore homescore
   systemctl status homescore-updater.service homescore-updater.timer
   sudo journalctl -u homescore-updater.service -n 40 --no-pager
   ```

The original Compose configuration is saved to `/var/lib/homescore-updater/compose.json` and `image.json` holds the active pin. Manage the migrated instance with both files, for example `sudo docker compose --project-directory /var/lib/homescore-updater -p homescore -f /var/lib/homescore-updater/compose.json -f /var/lib/homescore-updater/image.json ps`. For a configuration change such as a port, pause the updater after any active operation, review the new private file and recreate the service with its existing pin. Use a separate project for [source builds](#deployment).

### Operation and recovery

- **Settings → Updates** shows the running build and host status. **Check now** reads GitHub Releases. **Update now** confirms a specific version and also works when automatic installation is off. The host reads the queue every three seconds and checks for releases every six hours. A manual check resets the next scheduled check.
- After verifying the image source, digest, platform and free-space reserve, the updater coordinates with `.homescore-maintenance.lock`, closes HTTP ingress and stops the application gracefully. It creates a pinned backup with the HomeScore CLI. The new image starts against the same volume. Internal HTTP checks validate the actual version, commit, SQLite and frontend. The host restores traffic after durable commit. Pause separate volume maintenance and manual Compose commands during the switch.
- A failed installation stops the new image, restores the verified snapshot with its original schema, sessions and tokens, and checks the old image. A durable phase outside the container distinguishes recovery before commit from finalizing a committed operation. A failed digest requires a manual retry or another release. Backups remain subject to retention. Rollback moves the migrated database and sidecars to the private `/data/.homescore-failed-BACKUP_ID` directory. After diagnosis the owner can retain them off-host or delete that specific directory.
- On `recovery-required`, inspect and retain the service journal, private `transaction.json`, Compose state, disk space, old image and pinned backup. Address the cause, then resume the existing transaction as root with the following commands. In `reverted`, the host only starts and checks the previous image because it may already have served traffic. In `committed`, it finalizes the update without restoring data.

  ```bash
  systemctl stop homescore-updater.timer homescore-updater.service
  cd /var/lib/homescore-updater
  jq '{ID,Phase,Backup,Previous,Target,Failure}' transaction.json
  tmp=$(mktemp public/.resume-XXXXXX)
  jq '.operation.phase = "rollback" | .operation.message = "Recovery resumed."' public/status.json > "$tmp"
  chmod 0644 "$tmp"
  mv -f "$tmp" public/status.json
  systemctl start homescore-updater.timer homescore-updater.service
  ```

If resuming fails, keep the service stopped and retain the data. Use the [manual restore to a fresh instance](#restore-to-a-fresh-instance). `maintenance rollback ID` requires a stopped server and a pinned snapshot. It overwrites the active database. Save the existing files before running it manually.

**Disabling and removing the updater.** Turning off automatic installation in the UI keeps checks and manual installs available. To stop the updater itself, wait for the transaction to finish, then run `sudo systemctl disable --now homescore-updater.timer` and `sudo systemctl stop homescore-updater.service`. HomeScore keeps using the last image. To remove the updater, remove its units, `/etc/homescore-updater` and binary, then run `sudo systemctl daemon-reload`. Keep both Compose files and the mounted directories until you migrate their configuration or recreate the service without the updater binds.

### Release with GitHub Actions

Keep default workflow permissions read-only in **Settings → Actions → General**. See the [CI checks](DEVELOPMENT.md#local-checks-and-ci). Releases require a public repository and a public GHCR package linked to `Vencite/homescore`, with Actions access from that repository. The workflow checks package visibility, rejects an explicitly different source repository, pulls the published image anonymously by digest and checks the source label. The GitHub Packages REST response may omit `repository`. Confirm **Repository source** in the package UI. [Package visibility and access](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)

The host reads public GitHub Releases and pulls from GHCR without credentials. The current updater ignores legacy `github-token`, `ghcr-user` and `ghcr-token` files. Revoke those tokens and remove the corresponding files if they were configured.

Review the full diff from the latest stable release and choose an unused version using the SemVer rules in [AGENTS.md](../AGENTS.md). Add the curated version section to [CHANGELOG.md](../CHANGELOG.md), including the full comparison link. The workflow validates that section and uses it as the GitHub Release body. Specify the minimum app version in `ops/release-manifest.sh`. Raising the minimum stops older clients and identifies the intermediate version. The v0.2.0 minimum is `v0.2.0`: the published v0.1.0 tree is the legacy PocketBase application and is not an upgrade source, so keep its volumes and import that data separately. Supported 0.2.0-development builds of the Go and SQLite application count as compatible. The workflow requires the current main SHA and an unused version. One run tests, builds and publishes. Integration tests run only when the changes since the previous release touch deployment, the updater, the installer or the database.

```bash
gh workflow run release.yml --ref main -f version=v0.2.0
gh run list --workflow release.yml
```

The workflow prepares and verifies all release assets at the exact SHA. It pushes the image, tags the verified commit and downloads the draft assets for byte-for-byte and checksum verification. The recorded GitHub asset digests must match before the workflow makes the release public. The updater skips drafts and prereleases. Actions uses `GITHUB_TOKEN` and synthetic data. Production SQLite, ZIPs, logs, keys and tokens stay on the host.

#### Manual release recovery commands

On a trusted workstation use a publisher account, a new version and the exact verified SHA. Run the [local checks and container check](DEVELOPMENT.md#local-checks-and-ci) for that SHA before publishing. Verify public visibility and package linkage before and after publishing the image. Pull anonymously by digest with an empty Docker configuration.

```bash
git fetch origin main
commit=$(git rev-parse origin/main)
test "$(git rev-parse HEAD)" = "$commit"
git status --porcelain
version=v0.2.0
image=ghcr.io/vencite/homescore
docker login ghcr.io
docker build --platform linux/amd64 --provenance=false --build-arg HOMESCORE_VERSION="$version" --build-arg HOMESCORE_COMMIT="$commit" \
  --label org.opencontainers.image.version="$version" --label org.opencontainers.image.revision="$commit" \
  --label org.opencontainers.image.source=https://github.com/Vencite/homescore -t "$image:$version" .
docker push "$image:$version"
# Insert the digest returned by push and verified by the pull below.
digest=sha256:...
anonymous=$(mktemp -d)
printf '{"auths":{"ghcr.io":{}}}\n' > "$anonymous/config.json"
docker --config "$anonymous" pull --platform linux/amd64 "$image@$digest"
docker run --rm "$image@$digest" version
assets=$(mktemp -d)
bash ops/build-release-assets.sh "$version" "$commit" "$digest" "$assets"
gh api repos/Vencite/homescore/git/refs -f ref="refs/tags/$version" -f sha="$commit"
notes=$(mktemp)
bash ops/release-notes.sh "$version" > "$notes"
gh release create "$version" "$assets/"* --draft --verify-tag --target "$commit" --notes-file "$notes"
fetched=$(mktemp -d)
gh release download "$version" --pattern '*' --dir "$fetched"
for file in "$assets/"*; do cmp -- "$file" "$fetched/${file##*/}" || exit 1; done
(cd "$fetched" && sha256sum --strict -c SHA256SUMS) || exit 1
gh release edit "$version" --draft=false --latest
```

After a workflow failure, inspect the actual resources. If the image, tag and draft already point to the same verified digest and commit, resume from the missing step. Use another unused version if publication needs a fresh start. Before removing a failed artifact, confirm that the release is still a draft, compare the tag SHA and package version ID to the run, and remove only its unpublished artifacts in GitHub settings. Retain working releases and deployed digests.

**Trust boundary.** A digest identifies an immutable image. The owner establishes trust through review of source, Actions, dependencies and the release. Limit repository and package write access and use 2FA. If an account or release is compromised, stop the updater and revoke affected tokens.

## Email and account recovery

In **Settings → Email**, configure an SMTP relay over verified TLS. Use mandatory STARTTLS (typically port 587) or implicit TLS (typically port 465). Authentication is optional. SMTP authentication uses PLAIN within verified TLS. An SMTP test sends a fixed message to the selected address. An accepted test records acceptance by the relay. Confirm receipt in the test mailbox.

Set the base URL to the origin users actually open, for example `https://home.example.test`. LAN and Tailscale installations can use a private HTTPS name reachable by the recipient. HTTP is accepted for loopback development only.

The application creates `smtp.key` with mode 0600 beside the SQLite database in the existing data volume when the first SMTP password is saved. The Compose data volume preserves it across container updates. Back up the key separately in protected storage with access restricted to the operator. SQLite snapshots and portable ZIP exports contain the encrypted password and omit the key. To recover it on a fresh volume, place the matching key beside the restored database with mode 0600 and ownership matching the database before enabling mail. If the key is lost, the app continues running with email unavailable for settings that include an encrypted password. Enter a replacement SMTP password or explicitly remove the old one if the relay requires no authentication. Restore invalidates pending password reset links.

When email recovery is unavailable, an operator with access to the data volume can reset the active owner's password during downtime. Stop the application and run the local command in an interactive terminal:

```sh
docker compose stop homescore
docker compose run --rm --entrypoint homescore homescore recover-owner
docker compose up -d homescore
```

The command reads the new password with terminal echo disabled and revokes the owner's sessions, API tokens and pending reset links.

### Upgrade the host updater binary

Application auto-update preference and **Check now** continue to cover
the application image. The host binary requires explicit root activation.
Automatic root replacement stays disabled. The original v0.2.0 worker
cannot verify signatures or pause for a replacement. A privileged,
isolated activation and power-loss rehearsal is required before unattended
activation can be supported.

The distribution build reports an updater version independently of the
application release tag and commit. Signed host metadata declares the
minimum updater version, minimum application version, host protocol,
state format, platform and binary digest. Legacy application manifests
are unchanged. The installer refuses a missing or untrusted signature,
an incompatible format, and the same or an older updater version.

Obtain the release maintainer's Ed25519 public key and fingerprint through
an independently authenticated channel. Confirm the fingerprint with the
maintainer and install the public key as
`/etc/homescore-updater-trust.pem`, owned by root with mode 0644. The
private key stays outside GitHub, CI, application containers and deployed
hosts. Rotation requires an independent verification and a deliberate
root-side key replacement. Revoke a compromised key by removing its
trust file on each host. There is no remote revocation or key rotation.
A compromised signing key remains trusted until the operator revokes it.

Confirm that the application update status is idle and the updater inbox
is empty. Stop the timer and service, then use a verified installer for
the signed release. Include `--legacy-updater` only when bootstrapping
the original updater, which has no independent version switch.

```bash
sudo systemctl stop homescore-updater.timer homescore-updater.service
sudo bash ./install.sh --version "$version" --upgrade-updater --legacy-updater
```

The installer locks out the worker and refuses an active application
transaction. It records the previous executable and activation marker in
`/var/lib/homescore-updater/host-activation`, then replaces the binary
atomically. The candidate cannot process application requests while the
marker exists. The installer verifies the systemd process, version, fresh
heartbeat, application readiness, original image and mounts before
committing activation. On a failed start it restores the prior executable
and checks its heartbeat. The application Compose files, volumes and
update settings remain in place.

After interruption, stop the updater service and timer again and rerun
the same verified installer. An offline recovery can run the previously
authenticated helper directly as root. The following example uses project
`homescore` and requires an existing pending marker.

```bash
sudo bash /var/lib/homescore-updater/host-activation/tools/activate-updater.sh / homescore false
```
An existing pending activation restores the
previous binary before any subsequent upgrade. Keep the staging directory
and inspect `journalctl -u homescore-updater.service` if recovery cannot
restart the previous service. Do not remove the marker to bypass a
failed recovery. After a successful activation the installer restarts the
timer if it is enabled.

For a signed host release, retain the workflow's verified draft with
`retain_draft=true`. Fetch its assets on the trusted signing host, confirm
the release commit and binary identities, and run
`bash ops/sign-updater.sh ASSET_DIR UPDATER_VERSION MIN_UPDATER_VERSION PRIVATE_KEY`.
Upload the resulting `homescore-updater.json` and
`homescore-updater.json.sig` to that draft and verify both again using
the trusted public key before the owner's separate publication decision.
