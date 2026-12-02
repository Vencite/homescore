# Back up and restore HomeScore

Owners use this guide to keep copies of household data, recover to a fresh
instance and retrieve operational diagnostics. See the [API guide](API.md#backups-and-diagnostics)
for HTTP operations and access rules.

## Managed backups

Owners manage the schedule and retention and see saved backups under **Settings → Backups**. Use **Create backup** or download an existing ZIP. A download creates no additional server copy. The unencrypted ZIP contains private data, password hashes and session data. Restrict access to it.

HomeScore backs up daily at **03:00 in the instance timezone** by default. After downtime it catches up at most the latest missed run. It keeps 14 daily, 5 manual and 3 pre-update backups, with a 1 GiB total budget and 64 MiB free-space reserve. Settings let you change the limits and time or disable the schedule. HomeScore reports an error if the last verified backup and pinned backups prevent it from meeting the budget. The budget includes database files and space for metadata. Creation also needs space for a temporary file.

## Backup storage

Compose mounts a separate `homescore-backups` volume at `/backups`. To use another drive, create a private directory on it and set its absolute path in `HOMESCORE_BACKUP_VOLUME`. On Linux, prepare the directory as follows.

```bash
sudo install -d -m 700 -o 65532 -g 65532 /mnt/backup-disk/homescore
HOMESCORE_BACKUP_VOLUME=/mnt/backup-disk/homescore docker compose up -d --build
```

Changing the location leaves existing backups and settings in the previous volume. Keep a verified copy off-host in case the database drive fails. Outside Compose, `HOMESCORE_BACKUP_DIR` names a private directory outside the data directory. Its parent must exist. The default appends `-backups` to the data path.

## Restore to a fresh instance

Stop household and integration writes before taking the final backup.
Download the ZIP to a private directory and retain the original data volume
through verification and cutover.

Run from the original Compose directory. Set `backup` to the ZIP path and
use an unused project name. The example creates separate project-scoped
data and backup volumes. For the stop command, use the original project name
if the instance was started with `-p`. If the host updater manages the instance,
[pause it](UPDATES.md#operation-and-recovery) after any active operation and
use its frozen Compose configuration to stop the original service.

```bash
backup=/path/to/homescore-backup-20261202-030000.zip
HOMESCORE_BACKUP_VOLUME=homescore-backups docker compose -p homescore-restored run --rm --no-deps --build -T homescore restore - < "$backup"
docker compose stop homescore
HOMESCORE_BACKUP_VOLUME=homescore-backups docker compose -p homescore-restored up -d
```

The CLI accepts a ZIP path or `-` for standard input. It validates archive format, SHA-256, SQLite integrity and migration compatibility before making the database active. The uncompressed database limit is 4 GiB. Passing a ZIP path avoids making a temporary copy of the archive. The CLI also accepts earlier SQLite files and verifies their integrity and schema without a manifest. Manual restore invalidates sessions and API tokens.

The ZIP includes the catalogue, completions, scores, accounts, avatars and household settings in SQLite. Retain private instance configuration separately, including `.env`, the timezone, HTTPS settings and mounts. The backup directory holds schedule and retention settings in `settings.json`. Reconfigure them or copy that file during downtime with mode 0600. Before switching traffic, sign in and check the catalogue, history, scores, members and settings. If needed, stop the restored instance and restart the original project with its volume.

## CLI backup and diagnostics

```bash
docker compose exec -T homescore homescore maintenance backup manual
docker compose exec -T homescore homescore maintenance backup pre-update
docker compose exec -T homescore homescore maintenance unpin ID
```

Managed backup prints its ID to stdout and operation details to stderr. Codes are `0` for success, `1` for failure, `2` for usage errors and `3` when the lock is busy. Code `1` can still come with an ID if the verified backup succeeded and a later status or retention step failed. The updater should then halt and check that backup. Backup type `pre-update` pins the copy when published. Run `maintenance unpin ID` after the update or rollback. The ID names `ID/homescore.sqlite` and `ID/manifest.json` in the backup directory.

The host updater uses the `.homescore-maintenance.lock` lock, a verified pre-migration backup and image digest pinning. See [updater installation and recovery](UPDATES.md).

`maintenance update-event STAGE` records `started`, `succeeded`, `failed` or `rolled-back` in the shared log. Limit the host updater’s own logs separately. HomeScore keeps up to 100 redacted events for 30 days in the data volume. Owners can download the log under **Settings → Diagnostics**. Use `docker compose logs homescore` for process logs, which rotate across three 10 MB files.

The older command `homescore backup DESTINATION` still exports a consistent and verified SQLite file to the specified path. It operates outside the managed list and retention.
