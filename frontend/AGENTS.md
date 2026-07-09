# AGENTS.md

## Purpose

React/Vite frontend for the HomeScore web app.

## Ownership

* Owns `frontend/` source, build tooling, UI setup, and frontend dependencies.
* Does not own PocketBase runtime files or product docs outside frontend-facing details.

## Local Contracts

* UI copy is Polish.
* Use React + Vite + TypeScript.
* Use Tailwind, shadcn/ui-compatible structure, Radix UI primitives, and lucide-react.
* Communicate with PocketBase through the official PocketBase JavaScript SDK.
* Auth is implemented through PocketBase `users`.
* Do not implement task CRUD, recommendations, history, scoring, or additional PocketBase collections until the matching roadmap stage.
* Dashboard `Start` (`/`) is a widget dashboard, not a task list. Widget max 3 items.
* `useCompleteTask` hook is the single completion path for all `Zrobione` buttons.
* Room status logic lives in `frontend/src/lib/roomStatus.ts` (deterministic, outside JSX).
* `/pomieszczenia` = list view; `/pomieszczenia/:id` = detail. Sidebar label is `Pomieszczenia`.
* Statistics live in `frontend/src/lib/statistics.ts` (pure). Charts use `recharts` (already a dependency) under `frontend/src/components/charts/`.
* PWA and mobile polish remain Etap 12 (not implemented). Do not wire service workers or manifests yet.

## Work Guidance

* Follow `DESIGN-clay.md` tokens and visual rules.
* Keep mobile-first layouts.
* Prefer small local components until repeated UI patterns exist.

## Verification

* Run `npm run typecheck`.
* Run `npm run lint`.
* Run `npm run build`.
* For visual/layout checks, give the user a concise manual browser checklist instead of running screenshots/headless visual tests, unless explicitly requested.

## Child DOX Index

No child docs yet.
