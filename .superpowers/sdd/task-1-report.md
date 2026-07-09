# Task 1 Report - fix weekly goal save

## Summary

Fixed weekly goal save/read mismatch in `frontend/src/lib/weeklyGoals.ts`.

Root cause from PocketBase evidence:
- create with `week_start: "YYYY-MM-DD"` succeeds and PocketBase normalizes it to `YYYY-MM-DD 00:00:00.000Z`
- later reads filter by raw `YYYY-MM-DD`, so existing goal is not found
- second save tries duplicate create and returns `400` unique validation error

Applied fix:
- added `toPocketBaseWeekStart(weekStart)` and `toWeekStartKey(value)`
- normalized `week_start` for `getWeeklyGoal()` filters and `upsertWeeklyGoal()` create/update payloads
- invalidated submitted week key from mutation input instead of current derived week

`WeekView.tsx` was not changed. Direct API repro made temporary UI logging unnecessary, so diff stayed minimal.

## Exact files changed

- `frontend/src/lib/weeklyGoals.ts`

## Commands run with results

1. `codemap .`
   Result: success; repo map generated for initial context.

2. `git status --short`
   Result: clean before edits.

3. `docker compose up -d pocketbase && docker compose exec -T pocketbase /pb/pocketbase migrate up && docker compose exec -T pocketbase /pb/pocketbase superuser upsert task1@example.com task1pass`
   Result: PocketBase running, migrations already up, temporary superuser created.

4. Create weekly goal via API with raw date:
   Result: success; PocketBase stored `week_start` as `2026-07-06 00:00:00.000Z`.

5. Duplicate create via API with same raw date:
   Result: reproduced exact `400` body:

   ```json
   {"data":{"household":{"code":"validation_not_unique","message":"Value must be unique."},"week_start":{"code":"validation_not_unique","message":"Value must be unique."}},"message":"Failed to create record.","status":400}
   ```

6. Raw vs normalized read filter check:
   Command result: `raw=0 normalized=1`

7. `cd frontend && npm run typecheck && npm run lint && npm run build`
   Result:
   - typecheck: PASS
   - lint: PASS with pre-existing warnings only (`0 errors`, `44 warnings`)
   - build: PASS; Vite production build succeeded

8. `graphify update .`
   Result: success; graph rebuilt.

9. `codemap --diff`
   Result: success; `frontend/src/lib/weeklyGoals.ts` only, `+19 -7`.

10. `git status`, `git diff`, `git log --oneline -10`
    Result: reviewed before commit.

## Self-review notes

- Public signatures unchanged: `useWeeklyGoal(householdId, weekStart)` and `useUpsertWeeklyGoal(householdId)` remain intact.
- Fix stays in shared helper layer, not UI caller, so `DashboardView` and `WeekView` both benefit.
- No new dependencies.
- No PocketBase migration needed; schema was already correct.
- Did not chase pre-existing lint warnings.

## Commit hash

`0402974e64858bea97e682a936c4465787153ed8` (`fix: normalize weekly goal dates`)

## Concerns

- Manual `/tydzien` browser flow was not executed because direct PocketBase API evidence already isolated root cause and user preference says avoid manual browser checks when user can do them. Frontend build/type/lint and API repro covered implementation risk.
