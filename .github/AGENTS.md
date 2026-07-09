# AGENTS.md

## Purpose

GitHub automation for CI and release workflows.

## Ownership

* Owns `.github/workflows/` and future GitHub Actions files in `.github/`.
* Does not own application code, product docs, or runtime deployment files outside GitHub automation.

## Local Contracts

* GitHub Actions workflows in this repo are currently disabled.
* Keep workflow files understandable and ready to re-enable later, but do not assume they are active.
* Agents must not create releases or tags manually; they only commit and push unless the user explicitly changes that workflow.

## Work Guidance

* Prefer the smallest built-in GitHub Actions primitives over third-party release tooling when automation is re-enabled.
* Keep permissions minimal in workflow files even when workflows are disabled.
* Reuse the same verification commands the repo already uses locally.

## Verification

* Validate workflow YAML with a parser or dry syntax check when possible.
* For CI changes, run the underlying local commands: `npm run typecheck`, `npm run lint`, `npm run build`, and `docker compose config`.

## Child DOX Index

No child docs yet.
