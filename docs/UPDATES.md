# HomeScore updates

Production uses the public Linux amd64 image `ghcr.io/vencite/homescore@sha256:…`. The updater runs as a systemd service on a host with local Docker Engine and Compose v2. The backend runs as UID/GID 65532. Docker access is equivalent to root access, so root owns the trusted updater, units and frozen Compose configuration. The app has two updater mounts, one for read-only status and one for the request queue. The host code defines paths, the repository and Docker arguments.

## One-time migration from `build: .`

The host needs Linux amd64, rootful Docker at `/var/run/docker.sock`, Compose v2, systemd and `jq`. Use the current Compose directory and the **same project name** shown by `docker compose ls`. The running container must support verified backups from #6. Save a separate ZIP and configuration on trusted storage before installation. For a customized Compose installation, check the port, timezone, environment and mount IDs first. The installer supports one instance with a named `/data` volume and a separate named volume or directory for `/backups`.

1. Review and build the trusted checkout on Linux amd64. Install the binary as root.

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

The original Compose configuration is saved to `/var/lib/homescore-updater/compose.json` and `image.json` holds the active pin. Manage the migrated instance with both files, for example `sudo docker compose --project-directory /var/lib/homescore-updater -p homescore -f /var/lib/homescore-updater/compose.json -f /var/lib/homescore-updater/image.json ps`. For a configuration change such as a port, pause the updater after any active operation, review the new private file and recreate the service with its existing pin. The original `docker compose up --build` remains available for development.

## Operation and recovery

- **Settings → Updates** shows the running build and host status. **Check now** reads GitHub Releases. **Update now** confirms a specific version and also works when automatic installation is off. The host reads the queue every three seconds and checks for releases every six hours. A manual check resets the next scheduled check.
- After verifying the image source, digest, platform and free-space reserve, the updater coordinates with the maintenance lock, closes HTTP ingress and stops the application gracefully. It creates a pinned backup with the HomeScore CLI under the #6 lock. The new image starts against the same volume. Internal HTTP checks validate the actual version, commit, SQLite and frontend. The host restores traffic after durable commit. Pause separate volume maintenance and manual Compose commands during the switch.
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

If resuming fails, keep the service stopped and retain the data. Use the [manual restore to a fresh instance](../README.md#restore-to-a-fresh-instance). `maintenance rollback ID` requires a stopped server and a pinned snapshot. It overwrites the active database. Save the existing files before running it manually.

**Disabling and removing the updater.** Turning off automatic installation in the UI keeps checks and manual installs available. To stop the updater itself, wait for the transaction to finish, then run `sudo systemctl disable --now homescore-updater.timer` and `sudo systemctl stop homescore-updater.service`. HomeScore keeps using the last image. To remove the updater, remove its units, `/etc/homescore-updater` and binary, then run `sudo systemctl daemon-reload`. Keep both Compose files and the mounted directories until you migrate their configuration or recreate the service without the updater binds.

## Release with GitHub Actions

Keep default workflow permissions read-only in **Settings → Actions → General**. Push and PR CI checks Go, the API contract, the frontend, Docker and the image switch using synthetic volumes. Releases require a public repository and a public GHCR package linked to `Vencite/homescore`, with Actions access from that repository. The workflow checks package visibility, rejects an explicitly different source repository, pulls the published image anonymously by digest and checks the source label. The GitHub Packages REST response may omit `repository`. Confirm **Repository source** in the package UI. [Package visibility and access](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility)

The host reads public GitHub Releases and pulls from GHCR without credentials. The current updater ignores legacy `github-token`, `ghcr-user` and `ghcr-token` files. Revoke those tokens and remove the corresponding files if they were configured.

Review changes, dependencies and workflows on main, choose the new version and specify the minimum app version in `ops/release-manifest.sh`. Raising the minimum stops older clients and identifies the intermediate version. The workflow requires the current main SHA, an unused version and passing CI for that SHA.

```bash
# Rehearse CI and public GHCR with the non-production rehearsal-* image tag
gh workflow run release.yml --ref main -f version=v0.2.0 -f publish=false
gh run list --workflow release.yml

# Owner runs this after a separate release decision
gh workflow run release.yml --ref main -f version=v0.2.0 -f publish=true
```

A rehearsal creates neither a Git tag nor a GitHub Release. Publication pushes the image, builds the manifest locally, tags the verified commit, prepares a release draft with notes and publishes it after confirming the attachment. The updater skips drafts and prereleases. Actions uses `GITHUB_TOKEN` and synthetic data. Production SQLite, ZIPs, logs, keys and tokens stay on the host.

### Manual release recovery commands

On a trusted workstation use a publisher account, a new version and the exact verified SHA. Verify public visibility and package linkage before and after publishing the image. Pull anonymously by digest with an empty Docker configuration.

```bash
git fetch origin main
commit=$(git rev-parse origin/main)
test "$(git rev-parse HEAD)" = "$commit"
git status --porcelain
version=v0.2.0
image=ghcr.io/vencite/homescore
(cd backend && go test ./... && go build ./...)
(cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build)
docker compose config --quiet
bash ops/check-build-context.sh
bash ops/test-update-compose.sh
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
