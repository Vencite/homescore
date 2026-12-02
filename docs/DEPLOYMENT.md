# Deploy HomeScore

This guide is for the person who installs HomeScore and manages its network
access and storage.

## Choose a startup path

- **Build from a checkout.** Follow the [quick start](../README.md#quick-start)
  to run the included Compose service on the local machine. This is the
  starting point for the current source.
- **Develop locally.** Follow the [development guide](DEVELOPMENT.md) to run
  the Go server and Vite with a separate database.
- **Run a released image.** Check [Releases](https://github.com/Vencite/homescore/releases)
  for a compatible stable release with a `homescore-release.json` manifest.
  For an existing Compose instance that meets the prerequisites, follow
  [host updater installation](UPDATES.md#one-time-migration-from-build-).
  It verifies the release and pins the image by digest. Keep the source
  deployment if a compatible release is unavailable.

## Configure Compose

Use [`.env.example`](../.env.example) as the template for a private `.env`
file next to [`docker-compose.yml`](../docker-compose.yml). Keep that file
with your private deployment configuration. Validate it before starting or
recreating the service:

```bash
docker compose config --quiet
```

By default the service listens on `127.0.0.1:8080` on the host. Change
`HOMESCORE_PORT` to use a different host port. `TZ` controls the instance
timezone, including scoring dates and the backup schedule. It defaults to
`Europe/Warsaw`.

## Keep the data and backup volumes

The Compose service mounts the `homescore-data` volume at `/data`.
It holds `homescore.sqlite` and survives container restarts and replacement.
Preserve the Compose project name so Compose reuses the same volume. Running
`docker compose down -v` removes the project's named volumes, including
the database and any backups stored in a project volume.

Compose mounts a separate `homescore-backups` volume at `/backups`. It can
still share the same disk as the database. See [backup storage and restore](BACKUPS.md)
for a separate drive and off-host copies.

## Give household members access

Complete first-run setup locally before sharing the address. For other
devices, use a private HTTPS address on your LAN or private network.
Terminate TLS at a reverse proxy, keep the direct HTTP port private and set
`HOMESCORE_SECURE_COOKIES=true` before exposing the HTTPS address. The UI
and API use the same origin. Use the configured HTTPS address for sign-in and
API requests.

The owner sets the household's default language. Members can choose their
own Polish or English interface in **Settings**. See the [API guide](API.md)
for integration tokens and language preference behavior.

On Android, use the browser's install option. In iOS Safari, choose
**Share → Add to Home Screen**. HomeScore needs a connection to the server.

## Preserve legacy prototype data

Keep any legacy `pocketbase/pb_data/` directory and the other PocketBase
files. The SQLite service needs a separate import for that format.
