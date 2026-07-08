# AGENTS.md

## Purpose

PocketBase runtime files for local development and future migrations/hooks.

## Ownership

* Owns `Dockerfile`, `pb_migrations/`, and future PocketBase-specific files.
* Does not own frontend code or product documentation.

## Local Contracts

* Keep PocketBase as the backend/auth/database/storage service.
* Keep migrations versioned under `pb_migrations/`.
* Do not add hooks or task-domain collections until the matching roadmap stage.
* Keep `pb_data` local and untracked.

## Work Guidance

* Prefer the standalone PocketBase binary in Docker for dev.
* Prefer repeatable migrations over manual-only collection setup.
* `./dev.sh` must run `docker compose exec -T pocketbase /pb/pocketbase migrate up` after `docker compose up -d pocketbase`, so empty local `pb_data` rebuilds schema from `pb_migrations/`.

## Verification

* Run `docker compose config` after Compose or Dockerfile edits.
* For runtime changes, start PocketBase and check `http://localhost:8090/api/health` and `http://localhost:8090/_/`.
* After migration changes, run `docker compose exec pocketbase /pb/pocketbase migrate up`.

## Child DOX Index

No child docs yet.
