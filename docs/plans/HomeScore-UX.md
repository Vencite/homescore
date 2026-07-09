---
plan name: HomeScore-UX
plan description: Dashboard data polish rollout
plan status: active
---

## Idea
Implement requested HomeScore UX/data improvements as a phased plan covering shared dashboard/task UI, room icons, fixed completion button sizing, weekly goal save bug, member avatars and readable user display names, weekly member-comparison dashboard, and room-grouped task tabs. Plan must preserve existing React/Vite/PocketBase patterns, Polish UI copy, DESIGN-clay tokens, `useCompleteTask` as the single completion path, and minimal PocketBase migrations. It should start with root-cause fixes for PocketBase date/user visibility issues, then add reusable helpers/components so repeated task rows across Pulpit, task tabs, search, room detail, history, and week views change consistently without broad refactors.

## Implementation
- Diagnose and fix weekly goal persistence by reading the PocketBase 400 response, normalizing `weekly_goals.week_start` to the PocketBase date format, and verifying create/update upsert behavior for a household member.
- Add a PocketBase migration and frontend types/helpers for household-readable users, avatar file support, and display-name/avatar URL resolution so other members no longer render as raw ids.
- Extend room creation/editing to persist `rooms.icon`, add a small fixed room icon picker, and expose room icons through task row rendering without new dependencies.
- Introduce shared task grouping and task row presentation helpers for room-grouped task tabs with `Do zrobienia` and `Zrobione` subgroups while keeping `useCompleteTask` and existing urgency/status logic.
- Polish dashboard widget hierarchy, global section/task font weights, task row room icons, and fixed-width `Gotowe`/`Zrobione` button sizing using existing DESIGN-clay tokens only.
- Update History and member-facing surfaces to render member avatars/display labels consistently using expanded `users` records and safe fallbacks.
- Refactor Week tab into a member-comparison dashboard with per-user colored weekly points chart, member score list, household goal, and existing supporting breakdowns reordered below.
- Update durable docs for data model and UI behavior, run frontend/PocketBase verification commands, run codemap/graphify checks when available, and commit each completed implementation task.

## Required Specs
<!-- SPECS_START -->
<!-- SPECS_END -->
