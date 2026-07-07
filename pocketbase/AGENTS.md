# AGENTS.md

## Purpose

PocketBase runtime files for local development and future migrations/hooks.

## Ownership

* Owns `Dockerfile` and future PocketBase-specific files.
* Does not own frontend code or product documentation.

## Local Contracts

* Keep PocketBase as the backend/auth/database/storage service.
* Do not add collections, migrations, hooks, or auth logic until the matching roadmap stage.
* Keep `pb_data` local and untracked.

## Work Guidance

* Prefer the standalone PocketBase binary in Docker for dev.
* Store future migrations under this subtree when the data model stage starts.

## Verification

* Run `docker compose config` after Compose or Dockerfile edits.
* For runtime changes, start PocketBase and check `http://localhost:8090/api/health` and `http://localhost:8090/_/`.

## Child DOX Index

No child docs yet.
