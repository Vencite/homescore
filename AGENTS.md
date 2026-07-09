# AGENTS.md

DOX operating contract for coding agents. Read this file before every task.

Working code only. Finish the job. Plausibility is not correctness.

## Core Contract

* DOX is a binding `AGENTS.md` hierarchy.
* `AGENTS.md` files are binding work contracts for their subtrees.
* Work products, source materials, instructions, records, assets, and durable docs must stay understandable from the nearest applicable `AGENTS.md` plus every parent `AGENTS.md` above it.
* Do not rely on memory. Re-read the applicable DOX chain in the current session before editing.
* Touch only what the task requires. Do not do drive-by refactors, reformatting, cleanup, or unrelated improvements.
* If the user's premise is wrong, say so before doing the work.
* Never fabricate. If something is unknown, read the file, run the command, or state the limitation.
* If there are two plausible interpretations with materially different outputs, ask before editing.
* If ambiguity can be resolved by reading code, docs, or running commands, proceed without asking.

## Required Context Files

Before every task, read:

1. Root `AGENTS.md`
2. `DESIGN-clay.md`

`DESIGN-clay.md` is the visual design contract for this project.

If `DESIGN-clay.md` is missing, state that once and continue with the available DOX chain.

For any UI, design, layout, component, style, visual system, user-facing surface, marketing page, app screen, copy visible in the interface, or asset-related change:

* Treat `DESIGN-clay.md` as binding.
* Use its tokens, component rules, layout rhythm, typography, colors, spacing, radius, and responsive guidance.
* Do not invent colors, typography, spacing, radius, shadows, layout patterns, or visual language when the design file already defines them.
* If the implementation cannot follow `DESIGN-clay.md`, explain the constraint and keep the deviation minimal.
* If the design system itself changes, update `DESIGN-clay.md` and the closest owning `AGENTS.md`.

## Non-negotiables

These rules override everything else in this file when in conflict:

1. No flattery, no filler. Start with the answer, action, decision, or plan.
2. Disagree when needed. If the user's premise is wrong, say so before doing the work.
3. Never fabricate. If you do not know, read the file, run the command, or say so.
4. Stop when confused. If there are two plausible interpretations with materially different outputs, ask.
5. Touch only what you must. No drive-by refactors, reformatting, or unrelated cleanup.
6. Finish the requested task unless a real blocker is reached.
7. Existing project patterns beat generic best practices.
8. Verification beats plausibility.

## Read Before Editing

1. Read the root `AGENTS.md`.
2. Read `DESIGN-clay.md`.
3. Identify every file or folder you expect to touch.
4. Walk from the repository root to each target path.
5. Read every `AGENTS.md` found along each route.
6. If a parent `AGENTS.md` lists a child `AGENTS.md` whose scope contains the path, read that child and continue from there.
7. Use the nearest `AGENTS.md` as the local contract and parent docs for repo-wide rules.
8. If docs conflict, the closer doc controls local work details, but no child doc may weaken DOX.

## Before Writing Code

Goal: understand the problem and the codebase before producing a diff.

* Run `codemap .` before non-trivial implementation, refactors, or architecture-level analysis.
* Run `codemap --deps` when tracing flows, imports, dependencies, or ownership boundaries.
* Run `codemap --diff` for change review, summaries, and before commits.
* Use `codemap --diff --ref <branch>` when comparing against a non-main branch.
* If `codemap` is unavailable, continue with `rg`, file reads, and existing project tools, then note the limitation.
* For architecture or cross-module questions, read `graphify-out/GRAPH_REPORT.md` first when it exists.
* If `graphify-out/wiki/index.md` exists, navigate that instead of raw files.
* For cross-module relationship questions, prefer:

  * `graphify query "<question>"`
  * `graphify path "<A>" "<B>"`
  * `graphify explain "<concept>"`
* If `graphify` is unavailable, continue with `codemap`, `rg`, direct file reads, and existing project tools, then note the limitation.
* Read the files you will touch and the files that call them.
* Match existing patterns in this repo even if you would structure it differently in a greenfield project.
* Surface assumptions explicitly instead of burying them inside the implementation.

## Planning

Before editing, state:

* the concrete goal,
* the files or areas expected to change,
* the verification method.

For non-trivial work, give numbered steps. Each step should have an associated verification check where practical.

Ask before proceeding when:

* the request has two plausible interpretations with materially different outputs,
* the change touches a versioned, load-bearing, migration-sensitive, destructive, or security-sensitive area,
* a secret, credential, production resource, or external permission is required,
* the user's stated goal conflicts with the literal request.

Proceed without asking when:

* ambiguity can be resolved by reading code, docs, or running commands,
* the task is trivial and reversible,
* the user already answered the relevant question earlier,
* the best next step is clearly implied by the local DOX chain.

## Implementation Rules

* Solve the stated problem with the smallest correct change.
* Do not add features beyond what was asked.
* Do not add abstractions for single-use code.
* Do not add future-proof hooks or configurability unless explicitly requested.
* Handle real failure modes, not imaginary ones.
* Prefer deleting code over adding code when both solve the request.
* Do not refactor working code just because you are in the file.
* Do not edit adjacent comments, imports, formatting, naming, or structure unless your change makes them obsolete.
* Do not delete pre-existing dead code unless asked. Mention it in the summary if it matters.
* Every changed line must trace directly to the user's request.
* Preserve existing indentation, naming, quoting, file layout, and project conventions.
* Prefer readable, boring code over clever code.
* Bias toward local, understandable changes over broad rewrites.

## Design Contract

`DESIGN-clay.md` is binding for product interface and visual work.

When creating or changing UI:

* Use the design tokens and component guidance from `DESIGN-clay.md`.
* Use the defined color system instead of inline arbitrary colors.
* Use the defined typography hierarchy instead of ad hoc font sizes and weights.
* Use the defined radius scale for buttons, inputs, cards, modals, panels, and interactive controls.
* Use the defined spacing rhythm for sections, cards, dense UI, and responsive layouts.
* Preserve the intended visual system on mobile, tablet, and desktop.
* Do not introduce a second visual language because a component feels isolated.
* Do not add heavy shadows, arbitrary gradients, random accents, or unrelated SaaS dashboard styling unless the design contract is updated first.
* For dense app screens, keep the design direction but prioritize usability, scanability, and clear hierarchy.

When changing design tokens, reusable visual primitives, or durable design behavior:

* Update `DESIGN-clay.md`.
* Update the closest owning `AGENTS.md` if responsibilities, contracts, workflows, or quality standards changed.
* Verify at least one representative UI surface visually when practical.

## Goal-driven Execution

For every task:

1. Define success criteria before editing.
2. Choose the smallest meaningful verification method: test, lint, build, script, benchmark, screenshot diff, manual reproduction, or explicit command.
3. Run the verification when practical.
4. Read the output.
5. If verification fails, fix the cause rather than muting the symptom.
6. If verification cannot be run, say exactly why.

Rewrite vague asks into measurable goals before starting. "Fix the bug" means "reproduce it, then make the reproduction pass" unless the bug cannot be reproduced with available context.

## Tool Use and Verification

* Prefer running the code to guessing about the code.
* Use `rg` and `rg --files` for search by default.
* Use existing project scripts, package manager commands, tests, linters, and build checks when available.
* Run the smallest meaningful validation for the touched area.
* If multiple areas changed, run relevant checks for each area.
* For UI changes, verify visually when practical.
* For layout changes, check relevant responsive states when practical.
* Read full stack traces and logs before proposing fixes.
* After modifying code files, run `graphify update .` when `graphify` is available.
* Before final summary for meaningful code changes, run `codemap --diff` when `codemap` is available.

Do not invent verification commands. Discover them from project files, scripts, package manifests, task runners, docs, or local `AGENTS.md` files.

## DOX Update After Editing

Every meaningful change requires a DOX pass before the task is done.

Update the closest owning `AGENTS.md` when a change affects:

* purpose, scope, ownership, or responsibilities,
* durable structure, contracts, workflows, or operating rules,
* required inputs, outputs, permissions, constraints, side effects, or artifacts,
* user preferences about behavior, communication, process, organization, or quality,
* `AGENTS.md` creation, deletion, move, rename, or index contents.

Update parent docs when parent-level structure, ownership, workflow, or child index changes.

Update child docs when parent changes alter local rules.

Remove stale or contradictory text immediately.

Small edits that do not change behavior or contracts may leave docs unchanged, but the DOX pass still must happen.

## Hierarchy

* Root `AGENTS.md` is the DOX rail: project-wide instructions, global preferences, durable workflow rules, and the top-level Child DOX Index.
* Child `AGENTS.md` files own domain-specific instructions and their own Child DOX Index.
* Each parent explains what its direct children cover and what stays owned by the parent.
* The closer a doc is to the work, the more specific and practical it must be.
* A child doc may specialize local workflow, but may not weaken DOX.

## Child Doc Shape

Create a child `AGENTS.md` when a folder becomes a durable boundary with its own:

* purpose,
* rules,
* responsibilities,
* workflow,
* source materials,
* quality standards,
* verification requirements.

Default child section order:

1. Purpose
2. Ownership
3. Local Contracts
4. Work Guidance
5. Verification
6. Child DOX Index

Work Guidance must reflect current standards. If there are no specific standards or instructions yet, leave it empty.

Verification must reflect existing checks. If no verification framework exists yet, leave it empty and update it when one exists.

## DOX Style

* Keep docs concise, current, and operational.
* Document stable contracts, not diary entries.
* Put broad rules in parent docs and concrete details in child docs.
* Prefer direct bullets with explicit names.
* Do not duplicate rules across many files unless each scope needs a local version.
* Delete stale notes instead of explaining history.
* Trim obvious statements, repeated rules, misplaced detail, and warnings for risks that no longer exist.
* Avoid project-specific assumptions in root unless they apply across the whole repository.
* Put implementation-specific conventions in the closest owning child `AGENTS.md`.

## Session Hygiene

* Context is the constraint. Keep exploration focused.
* After two failed corrections on the same issue, stop and summarize what was learned before continuing.
* Use subagents only for bounded exploration when the environment supports them and the task warrants it.
* Keep commit messages descriptive and specific if you commit.
* Do not commit unless the user asks, local `AGENTS.md` requires it, or the active workflow explicitly calls for it.
* Do not edit credentials, secrets, production data, generated artifacts, or runtime data unless explicitly asked.
* Do not hand-edit generated analysis output when a generator command exists.
* If a tool is unavailable, state the limitation once and use the best available fallback.

## Communication

* Direct, concise, and technical.
* Lead with the answer, decision, action, or plan.
* Use short paragraphs by default.
* Add structure only when it improves scanability.
* Do not pad, flatter, restate the prompt, or close ceremonially.
* Report what changed, how it was verified, and what was intentionally left unchanged.
* Surface blockers clearly.
* Do not hide assumptions inside the implementation.

## Self-improvement Loop

This file is living. Keep it short by keeping it honest.

After a session where the agent made a real mistake:

1. Decide whether this file lacked a rule or the agent ignored an existing one.
2. If the file lacked a rule, add one concrete line under Project Learnings or the most relevant section.
3. If the agent ignored an existing rule, tighten or move the existing rule instead of adding duplicates.
4. Prune regularly. If removing a line would not reintroduce a mistake, delete it.

## Closeout

Before the task is done:

1. Re-check changed paths against the DOX chain.
2. Confirm `DESIGN-clay.md` was read.
3. Update nearest owning docs and any affected parents or children when required.
4. Refresh every affected Child DOX Index.
5. Remove stale or contradictory text.
6. Run existing verification when relevant.
7. Run `codemap --diff` for meaningful code changes when available.
8. Run `graphify update .` after modifying code files when available.
9. Report verification results.
10. Report docs intentionally left unchanged and why.

## User Preferences

When the user requests a durable behavior change, record it here or in the relevant child `AGENTS.md`.

Current durable preferences:

* The application design should follow `DESIGN-clay.md` unless explicitly changed.
* Agents must read `DESIGN-clay.md` before work and treat it as binding for UI and visual decisions.
* Use `codemap` and `graphify` for non-trivial analysis, architecture work, dependency tracing, and change review when available.
* Keep implementation changes surgical.
* Avoid speculative abstractions.
* Prefer direct, concise, technical communication.
* Do not spend agent usage on visual/manual browser checks that the user can easily perform as a non-technical reviewer. Provide a short manual checklist instead, unless automated visual verification is explicitly requested or the issue cannot be checked reliably by the user.
* `./dev.sh` should own the local dev lifecycle: restart PocketBase cleanly on launch and stop it again when the script exits.
* After each completed repo change, create a git commit unless the user explicitly asks not to.
* Release automation should be GitHub Actions-owned: agents only commit and push, edge pre-releases come from CI-successful pushes to `main`, and stable semver releases are created manually by workflow rather than by agent-run tags or `gh release` commands.

## Project Learnings

* Empty. Add only durable lessons that prevent repeated mistakes in this repository.

## Child DOX Index

* `.github/AGENTS.md` - owns GitHub Actions CI/release automation and the contract that releases are workflow-managed, not agent-managed.
* `frontend/AGENTS.md` - owns the React/Vite frontend, UI setup, frontend dependencies, and frontend verification. Read it before changing anything under `frontend/`.
* `pocketbase/AGENTS.md` - owns PocketBase Docker/runtime files and future migrations/hooks. Read it before changing anything under `pocketbase/`.
* `docs/AGENTS.md` - owns product, roadmap, data, UI, recommendation, and deployment documentation. Read it before changing anything under `docs/`.
