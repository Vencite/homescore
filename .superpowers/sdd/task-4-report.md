# Task 4 Report — Shared room grouping for task tabs

## Status

- Result: implemented
- Code commit: `37cc2512240f50a1acad74488fa61a9afe2d26d8` (`feat: group tasks by room`)

## Scope delivered

- Added pure grouping helper in `frontend/src/lib/taskGrouping.ts`
- Added shared row component in `frontend/src/components/TaskListRow.tsx`
- Added shared room group component in `frontend/src/components/TaskRoomGroup.tsx`
- Converted `TodayView`, `QuickPointsView`, and `OverdueView` to room-grouped task rendering
- Converted `RoomDetailView` from duplicate sections to `Do zrobienia` / `Zrobione`
- Converted `TaskSearchBox` results to shared row rendering
- Added grouped-task CSS in `frontend/src/index.css`

## Key decisions

- Kept existing urgency sorting before grouping so subgroup order stays stable.
- Kept `useCompleteTask` as single completion path. No new completion logic added.
- Stored `todayLogId` on grouped items to avoid repeating lookup logic across grouped renders.
- Used strongest non-browser evidence only, per user instruction to skip Playwright/manual browser/login verification.

## Commands run

### Context / analysis

```bash
codemap .
graphify update .
codemap --diff
```

### Verification

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
cd frontend && npm run typecheck && npm run lint && npm run build
```

## Verification results

### `npm run typecheck`

- Pass
- Fresh run completed successfully twice.

### `npm run lint`

- Pass with warnings only.
- After local cleanup, warnings remained only in pre-existing unrelated files:
  - `frontend/src/views/DashboardView.tsx`
  - `frontend/src/views/RoomsView.tsx`
  - `frontend/src/views/TaskCatalog.tsx`
  - `frontend/src/views/TaskFormSheet.tsx`
  - `frontend/src/views/WeekView.tsx`
- No lint warnings remained in touched Task 4 files.

### `npm run build`

- Pass
- Vite production build completed successfully twice.
- Existing bundle-size warning remained (`>500 kB` chunk). No Task 4-specific build failure.

## Manual/browser verification

- Not run.
- User explicitly asked to skip Playwright/manual browser/login verification for this task.
- Replaced with strongest non-browser evidence available: typecheck, lint, build, codemap diff, graphify refresh, self-review.

## Self-review

- `taskGrouping.ts` stays pure and keeps current sort semantics: room groups sort by Polish room name, tasks inside groups keep caller-provided order.
- Shared `TaskListRow` keeps current completion button path and room icon treatment consistent across grouped tabs and search.
- `OverdueView` still keeps urgency/status metadata in each row and preserves `showAll` sectioning.
- `RoomDetailView` intentionally does not render nested room-group header because route already has room-level page header.
- No new dependencies.
- No DOX updates needed: no durable contract, ownership, or design-token changes.

## Concerns

- Visual/layout behavior on `/dzisiaj`, `/zalegle`, `/szybkie-punkty`, `/pomieszczenia/:id`, and task search was not browser-checked because user explicitly waived manual/browser verification.
- Repo still has unrelated lint warnings and existing build chunk-size warning.
