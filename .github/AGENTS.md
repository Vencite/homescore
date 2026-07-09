# AGENTS.md

## Purpose

GitHub automation for CI and release workflows.

## Ownership

* Owns `.github/workflows/` and future GitHub Actions files in `.github/`.
* Does not own application code, product docs, or runtime deployment files outside GitHub automation.

## Local Contracts

* `ci.yml` is the single shared verification gate for GitHub automation.
* Pushes to `main` may create automated edge pre-releases, but only after CI succeeds.
* Stable releases are manual and semver-only: `vMAJOR.MINOR.PATCH`.
* Agents must not create releases or tags manually; they only commit and push.
* Release workflows must avoid duplicate releases for the same tag.

## Work Guidance

* Prefer the smallest built-in GitHub Actions primitives over third-party release tooling.
* Keep permissions minimal; grant `contents: write` only to workflows that create or update releases/tags.
* Reuse the same verification commands the repo already uses locally.

## Verification

* Validate workflow YAML with a parser or dry syntax check when possible.
* For CI changes, run the underlying local commands: `npm run typecheck`, `npm run lint`, `npm run build`, and `docker compose config`.

## Child DOX Index

No child docs yet.
