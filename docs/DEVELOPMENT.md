# Develop HomeScore

Use this guide to run HomeScore from source and verify a change before publishing it.

## Local setup

Use Node.js 24 with npm, as in CI and the Docker build. The Go module requires
Go 1.25 or newer. CI uses the version selected from [`go.mod`](../backend/go.mod)
and the [Docker build](../Dockerfile) uses Go 1.26.

From the repository root:

```bash
./dev.sh
```

Open [localhost:5173](http://127.0.0.1:5173). The script starts Vite with hot
reload, rebuilds the backend when Go code or migrations change and proxies
`/api` to the Go server on `HOMESCORE_PORT`. It installs frontend dependencies
if needed and keeps development data in `.data/` by default. The script
loads and executes the root `.env` as shell input. Use a file you trust and
keep the development configuration separate from production data.

Use the [localization guide](I18N.md) when changing interface text,
formatting, errors or language preferences.

## Local checks and CI

Run the checks relevant to the change from the repository root:

```bash
(cd backend && go test ./... && go build ./...)
(cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build)
```

The Go suite includes the [API contract check](API.md). The frontend suite
includes locale checks. For UI changes, exercise the affected flow in a
local browser using synthetic data. After the frontend build, install the
Playwright Chromium browser with `(cd frontend && npx playwright install chromium)`
and run `bash ops/test-browser.sh`. The test starts its own server on loopback
port 15340 and removes its disposable SQLite data on exit.

For deployment changes, validate Compose and test in a separate project
with private test volumes and a free loopback port. For a full local
container rehearsal, use this sequence with Docker and Compose available:

```bash
docker compose config --quiet
bash ops/check-build-context.sh
docker compose build
bash ops/test-update-compose.sh
```

The upgrade and rollback test uses synthetic volumes and runs the integration
test with `sudo`. Keep release rehearsal separate from routine edits and
follow the [release procedure](OPERATIONS.md#release-with-github-actions) for
GHCR verification of the exact release SHA.

[GitHub Actions CI](../.github/workflows/ci.yml) runs backend and frontend
checks for pull requests and pushes to `main`. New commits cancel superseded
checks on the same pull request. CI also runs installer fixtures, validates
Compose and the build context, builds the deployment image, and exercises
upgrade and rollback when the diff touches deployment inputs or when called by
the release workflow. Changes confined to frontend source, documentation and
design references use the application checks. Report local and remote results
according to the checks actually run.

Run `bash ops/test-install.sh` for installer argument, artifact failure, port,
transaction and Tailscale checks against synthetic command fixtures. This
does not install systemd services or build release assets.

Task catalog view preferences are scoped to the current household and user.
Use the View control to group, sort or change density without changing filters.
Existing tasks edit in place. Check draft preservation when a filter hides the
row, cancellation, and focus after a save. Test quick logging and queued undo
with synthetic tasks, including two separate completions of the same task.
