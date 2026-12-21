# HomeScore

## Delivery and verification

- Start and continue all work on `main`. If a prompt requests another branch,
  ask the user to confirm the exception and wait for confirmation before
  starting work or changing branches.
- Commit only task-scoped changes. After local verification, publish to `origin/main`
  and verify the remote commit. Follow explicit publishing instructions and
  repository protection rules.
- For a supplied GitHub issue, post the changes, verification results and commit
  link after completing the work. Close it as completed and confirm its state.
- Run focused local checks for the affected behavior and reuse results while
  their inputs are unchanged. Verify visible UI in a local browser with synthetic
  data and deployment changes in isolated Compose when available.
  See [development](docs/DEVELOPMENT.md).
- Batch verified changes into one push when practical. Routine delivery ends
  after local checks and remote SHA verification. Wait for CI only when requested,
  required to merge or release, or needed for a check unavailable locally.
  When waiting, watch the final SHA once and inspect logs only on failure.
- Keep GitHub Actions enabled during development. Fast CI covers application
  tests, the API contract, lint, type checking and builds. Prefer focused local
  validation and keep routine CI proportional to the project.
- Run integration tests for deployment, updater, installer, database and
  infrastructure changes or targeted diagnosis. Reuse passing results while
  relevant inputs are unchanged. See [CI checks](docs/DEVELOPMENT.md#local-checks-and-ci).
- Release with one run of the [release workflow](docs/OPERATIONS.md#release-with-github-actions).
  When the owner asks for the next version, choose it, finish its changelog
  section, push, start the workflow and confirm the published release. The
  workflow runs CI, and integration tests when the changes since the last
  release need them.

## Stable versions and changelog

- Check published stable releases, tags and package versions. Choose the next
  unused version from the latest stable and the complete unreleased diff.
  Explain the choice before publication. Never bump per issue within a batch.
- Use Semantic Versioning. PATCH covers compatible fixes and small corrections.
  MINOR covers substantial compatible features, new modules and 0.x milestones.
  Document compatibility changes explicitly. Require explicit owner approval for
  MAJOR releases (including 1.0.0) and intentional breaking changes.
- Every stable release uses its curated section in [CHANGELOG.md](CHANGELOG.md).
  Include an overview, relevant Added, Changed and Fixed sections, security
  and upgrade notes when needed, and a full comparison link. Omit empty sections.

## API and authorization

- Assess API impact before changing behavior. Expose business capabilities
  through the existing REST `/api` with shared validation, authorization and
  domain logic for the UI and integrations. Visual changes, internal mechanisms
  and host operations need no endpoint. Record other exceptions in the issue
  and repository.
- Specify access for each operation. Justify public access. Otherwise require
  a member or owner session, an explicit Bearer scope, or CLI or host access.
  Deny Bearer by default. Check resource rights, roles, scopes,
  `X-HomeScore-User` and cross-origin protections. Limit requests and minimize
  data. Treat secrets as write-only except when issuing a credential once.
- Preserve clients, stable codes and semantics. Breaking changes require owner
  approval, versioning and a migration plan. Verify side effects, concurrency,
  retries and idempotency where relevant.
- Update the implementation, tests, [OpenAPI](docs/openapi.yaml) and the
  [API guide and route/access tables](docs/API.md) together. Run the full Go
  suite and the documented API contract check. Report affected operations,
  access, compatibility, exceptions and coverage.

## Documentation and localization
- UI work starts with [DESIGN.md](docs/DESIGN.md). Reuse its tokens and shared
  components. Extend a shared variant before adding route-specific styling.
  Verify synthetic Polish and English views at mobile and desktop widths in a
  local browser: run `bash ops/screenshots.sh` and inspect the contact sheets
  in `screenshots/` before and after the change. Fix verified layout
  regressions before completion. Keep every view on the shared page
  structure, period toolbar, control height and card title pattern in
  DESIGN.md instead of view-specific variants.

- Store editable UX/UI mockups as SVGs in `/design/issue-<number>-<topic>/`
  on `main` and link to them from the corresponding GitHub issue. Do not
  maintain separate design-only branches. Keep mockups synthetic and excluded
  from the production Docker build context and image.

- Keep README to the product overview and quick start. Edit it only for material
  changes to the product proposition, major capabilities, supported startup,
  important compatibility or safety notices, or documentation navigation.
  Prefer consolidating existing bullets to adding more.
- Find the audience and canonical page in the [docs index](docs/README.md).
  Read the relevant pages, code and tests. Update the canonical page in
  place, remove stale text and link to it from elsewhere. Use the index for
  ownership and size guidance. Keep permanent rules here and issue-specific
  plans and reports in GitHub.
- Put operator procedures for deployment, backups, restore, updates and releases
  in [Operations](docs/OPERATIONS.md). Put module boundaries, data ownership
  and domain invariants in [Architecture](docs/ARCHITECTURE.md).
- Update relevant docs, contracts and tests with behavior changes. For a refactor
  or visual fix with unchanged documented behavior, record the reason for
  leaving the docs as-is in the completion summary. Investigate discrepancies
  between docs and code. Preserve application behavior during docs-only work.
- Write repository documentation in concise English with consistent names.
  Use verified commands, paths and prerequisites, and synthetic examples
  free of secrets, household records and internal deployment identifiers.
- Provide complete Polish and English catalogs for user-facing changes and run
  locale checks before merging. Keep UI text in translations. Follow the
  [localization guide](docs/I18N.md) for formatting, stable errors, email and
  intentional literals such as brand names, user content and identifiers.
