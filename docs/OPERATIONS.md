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

Review changes, dependencies and workflows on main, choose the new version and specify the minimum app version in `ops/release-manifest.sh`. Raising the minimum stops older clients and identifies the intermediate version. The v0.2.0 minimum is `v0.2.0`: the published v0.1.0 tree is the legacy PocketBase application and is not an upgrade source, so keep its volumes and import that data separately. Supported 0.2.0-development builds of the Go and SQLite application count as compatible. The workflow requires the current main SHA, an unused version and passing CI for that SHA.

```bash
# Rehearse CI and public GHCR with the non-production rehearsal-* image tag
gh workflow run release.yml --ref main -f version=v0.2.0 -f publish=false
gh run list --workflow release.yml

# Owner runs this after a separate release decision
gh workflow run release.yml --ref main -f version=v0.2.0 -f publish=true
```

A rehearsal creates neither a Git tag nor a GitHub Release. Publication pushes the image, builds the manifest locally, tags the verified commit, prepares a release draft with notes and publishes it after confirming the attachment. The updater skips drafts and prereleases. Actions uses `GITHUB_TOKEN` and synthetic data. Production SQLite, ZIPs, logs, keys and tokens stay on the host.

#### Manual release recovery commands

On a trusted workstation use a publisher account, a new version and the exact verified SHA. Run the [local checks and container rehearsal](DEVELOPMENT.md#local-checks-and-ci) for that SHA before publishing. Verify public visibility and package linkage before and after publishing the image. Pull anonymously by digest with an empty Docker configuration.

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
bash ops/release-manifest.sh "$version" "$commit" "$digest" > /tmp/homescore-release.json
jq . /tmp/homescore-release.json
gh api repos/Vencite/homescore/git/refs -f ref="refs/tags/$version" -f sha="$commit"
gh release create "$version" /tmp/homescore-release.json --draft --verify-tag --generate-notes
gh release view "$version" --json isDraft,assets,tagName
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
