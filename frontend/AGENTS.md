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
* Do not implement auth, CRUD, recommendations, history, scoring, or PocketBase collections until the matching roadmap stage.

## Work Guidance

* Follow `DESIGN-clay.md` tokens and visual rules.
* Keep mobile-first layouts.
* Prefer small local components until repeated UI patterns exist.

## Verification

* Run `npm run typecheck`.
* Run `npm run lint`.
* Run `npm run build`.

## Child DOX Index

No child docs yet.
