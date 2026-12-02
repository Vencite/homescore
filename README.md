# HomeScore

A private app for household members with a shared chore catalogue, completion history, statistics and suggestions in Polish and English.

## Getting started

Install Docker with Compose v2 and run the following command from the repository directory.

```bash
docker compose up -d --build
```

Open [HomeScore](http://127.0.0.1:8080). Choose a language, name your household and create an administrator account. Add accounts under **Settings → Members → Add member**. The sign-in screen appears when you sign out or your session expires. Members can choose their interface language in **Settings**. The owner can also set the household default.

The server serves the API and interface from the same address. The named volume `homescore-data` stores `homescore.sqlite` under `/data`. Container restarts and upgrades preserve the volume.

See [.env.example](.env.example) for optional settings. The defaults are `127.0.0.1:8080` and `Europe/Warsaw`. For access from other devices, serve the app over HTTPS and set `HOMESCORE_SECURE_COOKIES=true`. Complete the first setup locally before sharing the address.

## Completions and scoring weeks

**Log completion** records a catalogue task or a one-off chore. The date defaults to the server's current date and the scoring week defaults to the week containing that date. You can choose a different scoring week. Future entries count from the completion date. The default weekly goal is 20 points per person. Only eligible points count towards the goal. The secondary score excludes the category selected in scoring settings.

`POST /api/completions` requires an `idempotency_key` unique to each intentional entry by the user. Repeating the same key and payload reuses the saved entry. The key stays reserved after deletion. Authenticated session writes must send the ID from `GET /api/session` in the `X-HomeScore-User` header.

Migration 002 preserves previous points and categories. It assigns entries to the week of their completion date and counts them towards the goal because the previous model counted all points and stored no historical eligibility flag.

## Catalogue and recommendations

Tasks can recur or be done as needed. Room, estimated duration and minimum interval are optional. Completing a task within the minimum interval prompts for confirmation. Flag as-needed tasks from their action menu. Migration 003 preserves the catalogue and history. Task type and priority remain available for older records and clients.

`GET /api/tasks` calculates status from the household's latest actual completion. `GET /api/recommendations` returns the ranking used on Home. The optional `minutes` limit accepts 5, 15 or 30 and includes tasks with a known estimate within that limit. For a 422 warning, resend the request with `confirm_early: true` only after the user confirms.

## API and integrations

Create a named token under **Settings → API and integrations**. Optional scopes allow logging your own completions, editing the catalogue or setting goals. Store the secret in the client's private configuration.

```bash
curl --fail-with-body -sS -H "Authorization: Bearer $TOKEN" "$BASE_URL/api/tasks"
```

The [REST API guide](docs/API.md) covers routes, permissions and examples, including Hermes.

## Install on a phone

Open the private HTTPS address. On Android, install the app from the browser menu. In iOS Safari, choose **Share → Add to Home Screen**. HomeScore requires a connection to the home server.

## Backup and restore

Administrators manage the schedule and retention and see saved backups under **Settings → Backups**. Use **Create backup** or download an existing ZIP. A download creates no additional server copy. The unencrypted ZIP contains private data, password hashes and session data. Restrict access to it.

HomeScore backs up daily at **03:00 in the instance timezone** by default. After downtime it catches up at most the latest missed run. It keeps 14 daily, 5 manual and 3 pre-update backups, with a 1 GiB total budget and 64 MiB free-space reserve. Settings let you change the limits and time or disable the schedule. HomeScore reports an error if the last verified backup and pinned backups prevent it from meeting the budget. The budget includes database files and space for metadata. Creation also needs space for a temporary file.

Compose mounts a separate `homescore-backups` volume at `/backups`. To use another drive, create a private directory on it and set its absolute path in `HOMESCORE_BACKUP_VOLUME`. On Linux, prepare the directory as follows.

```bash
sudo install -d -m 700 -o 65532 -g 65532 /mnt/backup-disk/homescore
HOMESCORE_BACKUP_VOLUME=/mnt/backup-disk/homescore docker compose up -d --build
```

Changing the location leaves existing backups and settings in the previous volume. The default volume shares the drive's failure risk. Outside Compose, `HOMESCORE_BACKUP_DIR` names a private directory outside the data directory. Its parent must exist. The default appends `-backups` to the data path.

### Restore to a fresh instance

Save a ZIP from the UI to a private directory. Stop writes before switching instances and retain the original volume. Restore into a new Compose project with separate data and backup volumes. Set `backup` to the ZIP path and keep using the separate backup directory for the restored project.

```bash
backup=/path/to/homescore-backup-20261202-030000.zip
HOMESCORE_BACKUP_VOLUME=homescore-backups docker compose -p homescore-restored run --rm --no-deps --build -T homescore restore - < "$backup"
docker compose stop homescore
HOMESCORE_BACKUP_VOLUME=homescore-backups docker compose -p homescore-restored up -d
```

The CLI accepts a ZIP path or `-` for standard input. It validates archive format, SHA-256, SQLite integrity and migration compatibility before making the database active. The uncompressed database limit is 4 GiB. Passing a ZIP path avoids making a temporary copy of the archive. The CLI also accepts earlier SQLite files and verifies their integrity and schema without a manifest. Manual restore invalidates sessions and API tokens.

The ZIP includes the catalogue, completions, scores, accounts, avatars and household settings in SQLite. Retain private instance configuration separately, including `.env`, the timezone, HTTPS settings and mounts. The backup directory holds schedule and retention settings in `settings.json`. Reconfigure them or copy that file during downtime with mode 0600. Before switching traffic, sign in and check the catalogue, history, scores, members and settings. If needed, stop the restored instance and restart the original project with its volume.

### CLI and updater integration

```bash
docker compose exec -T homescore homescore maintenance backup manual
docker compose exec -T homescore homescore maintenance backup pre-update
docker compose exec -T homescore homescore maintenance unpin ID
```

Managed backup prints its ID to stdout and operation details to stderr. Codes are `0` for success, `1` for failure, `2` for usage errors and `3` when the lock is busy. Code `1` can still come with an ID if the verified backup succeeded and a later status or retention step failed. The updater should then halt and check that backup. Backup type `pre-update` pins the copy when published. Run `maintenance unpin ID` after the update or rollback. The ID names `ID/homescore.sqlite` and `ID/manifest.json` in the backup directory.

The host updater uses the `.homescore-maintenance.lock` lock, a verified pre-migration backup and image digest pinning. [Installation, disabling, release and recovery](docs/UPDATES.md).

`maintenance update-event STAGE` records `started`, `succeeded`, `failed` or `rolled-back` in the shared log. The host updater should also limit its own logs. HomeScore keeps up to 100 redacted events for 30 days in the data volume. Administrators can download the log under **Settings → Diagnostics**. Use `docker compose logs homescore` for process logs, which rotate across three 10 MB files.

The older command `homescore backup DESTINATION` still exports a consistent and verified SQLite file to the specified path. It operates outside the managed list and retention.

Keep any legacy prototype data in `pocketbase/pb_data/` along with all PocketBase files. That format needs a separate import.

## Production updates

Production can use public GHCR images and update through the host systemd service. Owners can manage updates under **Settings → Updates**. Development can still build images locally.

[Release preparation, updater installation and recovery](docs/UPDATES.md)

## Local development

Local development requires Go 1.26, Node.js 24 and npm. The dev script starts Vite with hot reload and rebuilds the backend when Go code or migrations change. It stores development data in `.data/` by default.

```bash
./dev.sh

(cd backend && go test ./... && go build ./...)
(cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build)
docker compose config
```

The local interface is available at [127.0.0.1:5173](http://127.0.0.1:5173). Vite proxies `/api` to the Go server on `HOMESCORE_PORT`.

## Code

- `backend/cmd/homescore` starts HTTP, wires the modules and serves the React build.
- `backend/internal/auth` manages households, accounts, profiles and revocable sessions. `database` owns migrations, backups and restoration.
- `backend/internal/tasks` manages the catalogue and calculates task status. `completions` snapshots catalogue values when logging completions. `scoring` calculates periods and totals and `recommendations` ranks suggestions. The UI reads these through the authenticated API.
- `frontend/src/features` contains settings, account setup and weekly view features. `views` assembles screens, `components` contains shared UI and `lib/api.ts` makes JSON requests. See the [localization guide](docs/I18N.md) for UI contributions.

See [GitHub Issues](https://github.com/Vencite/homescore/issues) for the current work.
