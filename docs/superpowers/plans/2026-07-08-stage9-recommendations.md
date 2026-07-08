# Etap 9 - Rekomendacje "Co zrobić teraz?" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a rule-based, deterministic recommendations screen on `/` (operational dashboard) that tells the user what to do now based on task statuses, points, type, room backlogs, missing weekly-goal points, and selected mode — without any LLM. Also fix the weekly-goal save bug, add on-demand tasks (`cadence_type = interval | on_demand`), and extend task status logic to treat on-demand tasks as non-overdue.

**Architecture:** (1) PocketBase migration adds `cadence_type` field and relaxes `interval_days` to optional. (2) Pure TypeScript module `frontend/src/lib/recommendations.ts` holds all scoring + selection + grouping logic, no React. (3) New `DashboardView` replaces `TodayView` on route `/`, composing weekly-points summary (existing `weekScore.ts`), mode switcher, recommendations list, rooms section, and quick access. (4) `taskStatus.ts` extended to emit a neutral `on_demand` status so overdue views and recommendations treat on-demand tasks correctly. No LLM, no Recharts, no new external deps.

**Tech Stack:** React 19 + Vite + TypeScript, @tanstack/react-query 5, PocketBase JS SDK 0.26, date-fns 4, zod 4, react-hook-form 7, Tailwind + Radix + lucide-react. PocketBase migrations are plain JS in `pocketbase/pb_migrations/`. All UI copy in Polish.

## Global Constraints

Copied verbatim from the Etap 9 brief and repo contracts:

- No LLM / AI for task selection. No randomness in recommendations.
- Do not persist recommendation results unless strictly necessary.
- UI is Polish, mobile-first.
- Bottom mobile nav stays fixed/sticky, icon-only, no text labels.
- Content must have bottom padding so fixed nav does not cover it.
- No horizontal overflow on 360–390 px viewport. Long names must not break layout.
- Use `points_snapshot` for weekly score, not current task points.
- Do not add Recharts charts (simple CSS progress bars only).
- Do not implement Etap 10+ scope: full room detail, monthly stats, CSV import, PWA polish, production deploy, LLM descriptions.
- Follow `DESIGN-clay.md` tokens: cream canvas `#fffaf0`, near-black primary `#0a0a0a`, brand palette pink/teal/lavender/peach/ochre/cream-card, radius scale xs6–xl24/pill9999, spacing scale xxs4–section96, no heavy shadows, no 7th brand color, touch target 44×44 min.
- PocketBase migrations are versioned JS files; `dev.sh` runs `migrate up` after compose up.
- Frontend verification commands run from `frontend/` dir: `npm run typecheck`, `npm run lint`, `npm run build`.
- Weekly goals are household-level (unique index on `household, week_start`), not per-user.
- Repo preference: commit after each completed repo change unless told otherwise.

## Stop Conditions (re-evaluate at Task 1 and Task 2)

Abort and report if any of these is true at implementation time:

1. Current code disagrees with the assumptions in this plan.
2. Docs and code contradict each other.
3. Collection or field names differ from `DATA_MODEL.md`.
4. Etapy 6, 7, or 8 are missing or behave differently than documented.
5. The current `tasks` / `task_logs` / `weekly_goals` / `taskStatus` model blocks safe delivery.
6. Weekly-goal bug cannot be fixed by either (A) adding `household` to the update patch or (B) a minimal rule migration.
7. `interval_days` cannot be relaxed from required to optional without a large refactor.
8. Implementing Etap 9 would require a large refactor outside its scope.

If triggered, stop and write a report listing: what is inconsistent, where it was found, possible interpretations, the decision needed before continuing. Do not guess, do not work around it silently.

## File Structure

**Created:**
- `pocketbase/pb_migrations/1783900000_stage9_task_cadence_type.js` — adds `cadence_type` field to `tasks`, relaxes `interval_days` required→optional, sets default `cadence_type='interval'`, backfills existing rows.
- `frontend/src/lib/recommendations.ts` — pure scoring + selection + grouping logic.
- `frontend/src/views/DashboardView.tsx` — new `/` operational dashboard.
- `frontend/src/components/RecommendationCard.tsx` — single recommendation card.
- `frontend/src/components/WeeklyPointsSummary.tsx` — weekly points + members breakdown.
- `frontend/src/components/RoomsDashboardSection.tsx` — rooms summary block.
- `frontend/src/components/RecommendationModeSwitcher.tsx` — mode chip/select.

**Modified:**
- `frontend/src/lib/weeklyGoals.ts` — fix `upsertWeeklyGoal` update patch to include `household`.
- `frontend/src/lib/tasks.ts` — add `CadenceType`, extend `Task` + `TaskInput`, add `cadenceLabels` / `describeCadence`.
- `frontend/src/lib/taskStatus.ts` — add `on_demand` to status union, label, sort weight, and `buildTaskStatusMap` guard.
- `frontend/src/views/TaskFormSheet.tsx` — add cadence radio, conditional `interval_days`, zod refine.
- `frontend/src/views/OverdueView.tsx` — skip `on_demand` tasks from overdue sections.
- `frontend/src/views/QuickPointsView.tsx` — keep simple; exclude `on_demand` unless `task_type==='quick'`.
- `frontend/src/App.tsx` — route `/` → `DashboardView`; keep `TodayView` reachable at `/dzisiaj` as a non-breaking fallback.
- `docs/ROADMAP.md` — mark Etap 9 done only after validation passes.
- `docs/DATA_MODEL.md` — document `cadence_type`.
- `docs/UI_SPEC.md` — document new `/` dashboard.
- `docs/RECOMMENDATION_LOGIC.md` — document implemented algorithm, modes, on-demand handling.

**Intentionally not modified:**
- `dev.sh`, `docker-compose.yml`, `README.md` (only if manual-check flow changes — it does not).
- `TodayView.tsx` logic (kept as `/dzisiaj` fallback, not deleted).

## Testing Strategy

No test framework is installed in this repo and the brief does not request one (YAGNI / ponytail). Verification for Etap 9 is:

1. `npm run typecheck` — catches type regressions across `tasks.ts`, `taskStatus.ts`, `recommendations.ts`, views.
2. `npm run lint` — catches style/suspicious patterns.
3. `npm run build` — catches build-time errors.
4. `recommendations.ts` is written as **pure functions with explicit, reviewable inputs and outputs** so behavior is testable by reading + manual scenarios.
5. Manual scenarios (listed in Task 12) verify the 7 modes, weekly-goal fix, on-demand tasks, rooms section, and cache invalidation end-to-end.

If the implementer prefers a unit test framework, they may add `vitest` as a dev dependency in Task 6 only (scoped to `recommendations.test.ts`), but this is optional and not required by the brief.

---

### Task 1: Fix weekly-goal upsert bug

**Files:**
- Modify: `frontend/src/lib/weeklyGoals.ts:34-42`

**Interfaces:**
- Consumes: `WeeklyGoalInput` (existing), PocketBase `pb.collection('weekly_goals')`.
- Produces: working `upsertWeeklyGoal` so `/tydzien` goal editor saves and the value is immediately visible + persists across reloads + does not create duplicates.

**Root cause (confirmed during planning):** `pocketbase/pb_migrations/1783800000_stage7_weekly_goals_rules.js` sets `updateRule = memberRule() && unchangedBodyRelation('household')`. `unchangedBodyRelation('household')` expands to `(@request.body.household = "" || @request.body.household = household)`. The current `upsertWeeklyGoal` update patch sends only `{ target_points }`, so `@request.body.household` is absent; PocketBase's rule evaluator rejects (or ambiguously evaluates) the absent field, blocking the update and leaving UI unchanged after save.

**Fix (surgical, no migration):** include `household` in the update patch. This makes the rule deterministically true and is the smallest correct change. Fallback (only if this still fails on the installed PocketBase version) is Task 1b: a minimal migration relaxing `updateRule` to `memberRule()`.

- [ ] **Step 1: Read current `upsertWeeklyGoal`**

Run: `rg -n "upsertWeeklyGoal" frontend/src/lib/weeklyGoals.ts`
Confirm the update branch sends only `{ target_points }`.

- [ ] **Step 2: Patch the update body to include `household`**

Replace the update call so the patch carries `household` from the input:

```ts
  if (existing) {
    return await pb.collection('weekly_goals').update(existing.id, {
      household: input.household,
      target_points: input.target_points,
    });
  }
```

Leave the create branch unchanged (it already sends the full input).

- [ ] **Step 3: Typecheck**

Run (from `frontend/`): `npm run typecheck`
Expected: PASS, no errors.

- [ ] **Step 4: Lint**

Run (from `frontend/`): `npm run lint`
Expected: PASS.

- [ ] **Step 5: Manual scenario — Scenariusz 1**

Run: `FRONTEND_PORT=5174 ./dev.sh`
Then in browser:
1. Log in, go to `/tydzien`.
2. Open goal editor, enter `30`, save.
3. Confirm UI shows `Cel: 30 pkt` immediately (no manual reload).
4. Reload page. Confirm goal still `30`.
5. Change to `40`, save. Confirm `Cel: 40 pkt`.
6. In PocketBase Admin (`http://127.0.0.1:<POCKETBASE_PORT>/_/`) inspect `weekly_goals`: exactly one row for this `household` + `week_start` (no duplicate).

If the update still fails (rule rejects even with `household` present), proceed to Task 1b. Otherwise skip to Task 2.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/weeklyGoals.ts
git commit -m "fix(weekly-goals): include household in upsert update patch

updateRule uses unchangedBodyRelation('household') which evaluates
@request.body.household; sending only target_points left the field
absent and blocked the update, so /tydzien goal edits did not persist."
```

### Task 1b (only if Task 1 Step 5 still fails): Relax weekly_goals updateRule

**Files:**
- Create: `pocketbase/pb_migrations/1783900005_stage9_weekly_goals_update_rule.js`

- [ ] **Step 1: Write migration**

```js
/// <reference path="../pb_data/pb-types.d.ts" />
migrate(
  (app) => {
    const c = app.findCollectionByNameOrId('weekly_goals');
    // Member of the household can update the goal; no body-relation check
    // (household is immutable here; goal is household-scoped by unique index).
    c.updateRule =
      '@request.auth.id != "" && households.id ?= @request.auth.id';
    app.save(c);
  },
  (app) => {
    const c = app.findCollectionByNameOrId('weekly_goals');
    c.updateRule =
      'households.id ?= @request.auth.id && (@request.body.household = "" || @request.body.household = household)';
    app.save(c);
  }
);
```

Note: the exact `memberRule()` expression used in stage7 migration must be reused verbatim for the forward rule. Read `1783800000_stage7_weekly_goals_rules.js` first and copy the literal string so member semantics stay identical.

- [ ] **Step 2: Restart PocketBase to apply migration**

Run: stop `./dev.sh` (Ctrl-C), then `FRONTEND_PORT=5174 ./dev.sh`
Confirm in dev.sh output: `migrate up` runs and the new migration is applied.

- [ ] **Step 3: Re-run Scenariusz 1**

Repeat Task 1 Step 5. Confirm save now works and no duplicate row.

- [ ] **Step 4: Commit**

```bash
git add pocketbase/pb_migrations/1783900005_stage9_weekly_goals_update_rule.js
git commit -m "fix(weekly-goals): relax updateRule to member-only

Task 1 patch alone was insufficient on installed PocketBase version;
rule still rejected updates with household present. Member-scoped rule
matches create semantics; unique index still prevents dupes."
```

---

### Task 2: PocketBase migration — add `cadence_type`, relax `interval_days`

**Files:**
- Create: `pocketbase/pb_migrations/1783900100_stage9_task_cadence_type.js`

**Interfaces:**
- Consumes: existing `tasks` collection from `1783518000_stage4_task_model.js`.
- Produces: `tasks.cadence_type` (select `interval` | `on_demand`, default `interval`, required), `tasks.interval_days` optional (min 1 when present). Existing rows backfilled to `cadence_type='interval'`.

**Stop check:** If `interval_days` cannot be flipped `required:false` in one migration without dropping data, abort and report — do not attempt a data-preserving rebuild here.

- [ ] **Step 1: Read current tasks schema block**

Run: `rg -n "interval_days" pocketbase/pb_migrations/1783518000_stage4_task_model.js`
Confirm it is `required: true`, `onlyInt: true`, `min: 1` (or equivalent via `options`).

- [ ] **Step 2: Write migration**

```js
/// <reference path="../pb_data/pb-types.d.ts" />
migrate(
  (app) => {
    const c = app.findCollectionByNameOrId('tasks');

    // Add cadence_type select (interval default for backfill).
    if (!c.fields.find((f) => f.name === 'cadence_type')) {
      const selectField = new Field({
        name: 'cadence_type',
        type: 'select',
        required: true,
        presentable: true,
        options: {
          maxSelect: 1,
          values: ['interval', 'on_demand'],
        },
      });
      c.fields.add(selectField);
    }

    // Relax interval_days: optional, still int >=1 when provided.
    const intervalField = c.fields.find((f) => f.name === 'interval_days');
    if (intervalField) {
      intervalField.required = false;
    }

    app.save(c);

    // Backfill existing rows.
    const records = app.dao.findRecordsByFilter(
      'tasks',
      'cadence_type = "" || cadence_type = null',
      '',
      0,
      0
    );
    for (const r of records) {
      r.set('cadence_type', 'interval');
      app.dao.saveRecord(r);
    }
  },
  (app) => {
    const c = app.findCollectionByNameOrId('tasks');
    const intervalField = c.fields.find((f) => f.name === 'interval_days');
    if (intervalField) {
      intervalField.required = true;
    }
    const cadenceField = c.fields.find((f) => f.name === 'cadence_type');
    if (cadenceField) {
      c.fields.remove(cadenceField);
    }
    app.save(c);
  }
);
```

- [ ] **Step 3: Apply migration via dev.sh**

Stop any running `./dev.sh`, then run: `FRONTEND_PORT=5174 ./dev.sh`
In startup output confirm the new migration applied cleanly (no errors).

- [ ] **Step 4: Verify schema via Admin UI**

Open `http://127.0.0.1:<POCKETBASE_PORT>/_/` → collections → `tasks`:
- `cadence_type` exists, select with `interval` + `on_demand`, required, default none (backfill handled in code).
- `interval_days` is no longer required.
- Existing task rows show `cadence_type = interval`.

- [ ] **Step 5: Commit**

```bash
git add pocketbase/pb_migrations/1783900100_stage9_task_cadence_type.js
git commit -m "feat(tasks): add cadence_type (interval|on_demand), relax interval_days

on-demand tasks have no fixed day interval (repairs, seasonal, ad-hoc).
interval_days now optional; cadence_type drives whether it is required.
Existing rows backfilled to cadence_type=interval."
```

---

### Task 3: Extend TS types for cadence

**Files:**
- Modify: `frontend/src/lib/tasks.ts`

**Interfaces:**
- Consumes: PocketBase `tasks` records now carrying `cadence_type`.
- Produces: `CadenceType = 'interval' | 'on_demand'`, `Task.cadence_type`, `TaskInput.cadence_type`, `TaskInput.interval_days` optional, helpers `cadenceLabels`, `describeCadence`.

- [ ] **Step 1: Add `CadenceType` union + labels**

Near the existing `TaskType` / `taskTypeLabels` definitions add:

```ts
export type CadenceType = 'interval' | 'on_demand';

export const cadenceLabels: Record<CadenceType, string> = {
  interval: 'Zadanie cykliczne',
  on_demand: 'Na żądanie',
};

export const cadenceShortLabels: Record<CadenceType, string> = {
  interval: 'cykliczne',
  on_demand: 'na żądanie',
};

export function describeCadence(task: {
  cadence_type?: CadenceType | null;
  interval_days?: number | null;
}): string {
  if (task.cadence_type === 'on_demand') return 'na żądanie';
  if (!task.interval_days || task.interval_days < 1) return 'brak interwału';
  return describeInterval(task.interval_days);
}
```

- [ ] **Step 2: Extend `Task` and `TaskInput` types**

On the `Task` type add field:
```ts
  cadence_type: CadenceType;
```
On `TaskInput` add:
```ts
  cadence_type?: CadenceType;
  interval_days?: number | null;
```
(Make `TaskInput.interval_days` optional. Keep `Task.interval_days` as `number` — interval rows still always carry it.)

- [ ] **Step 3: Default cadence on read (defensive)**

In `listTasks` mapping (or wherever raw records become `Task`), if a record lacks `cadence_type`, default to `'interval'`. Locate the mapping with `rg -n "interval_days" frontend/src/lib/tasks.ts` and ensure the mapping carries `cadence_type: (record.cadence_type as CadenceType) ?? 'interval'`.

- [ ] **Step 4: Typecheck**

Run (from `frontend/`): `npm run typecheck`
Expected: errors in `TaskFormSheet.tsx` / `weeklyGoals.ts` consumers are expected and fixed in later tasks; if `tasks.ts` itself is clean, proceed.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/tasks.ts
git commit -m "feat(types): add CadenceType and extend Task/TaskInput

Prepares model for on-demand tasks (cadence_type=on_demand).
interval_days becomes optional on input; interval rows keep it."
```

---

### Task 4: Extend `taskStatus.ts` for on-demand

**Files:**
- Modify: `frontend/src/lib/taskStatus.ts`

**Interfaces:**
- Consumes: `Task` with `cadence_type`, `interval_days`, `task_type`, `priority`.
- Produces: `TaskStatus` now includes `'on_demand'`; `TASK_STATUS_LABELS.on_demand = 'na żądanie'`; `TASK_STATUS_SORT_WEIGHT.on_demand = 50` (lowest, below `ok`); `buildTaskStatusMap` returns neutral `on_demand` info for on-demand tasks (no date math, never overdue); `computeUrgencyScore` handles `on_demand`.

- [ ] **Step 1: Add `on_demand` to status union + labels + weights**

Locate `TaskStatus` union and add `| 'on_demand'`. Locate `TASK_STATUS_LABELS` and add:
```ts
  on_demand: 'na żądanie',
```
Locate `TASK_STATUS_SORT_WEIGHT` and add:
```ts
  on_demand: 50,
```
(50 is intentionally below `ok` = 100 so on-demand never dominates overdue/urgency lists.)

- [ ] **Step 2: Guard `buildTaskStatusMap` for on-demand**

In `buildTaskStatusMap`, before computing days/interval/status, check cadence. The map builder iterates tasks; for each task:

```ts
    if (task.cadence_type === 'on_demand') {
      const priority = task.priority ?? 0;
      map.set(task.id, {
        status: 'on_demand',
        label: TASK_STATUS_LABELS.on_demand,
        lastCompletedAt: last?.completed_at ?? null,
        daysSinceLastDone: null,
        intervalDays: null,
        urgencyScore: 50 * 1000 + priority * 10,
      });
      continue;
    }
```

Keep the existing date-based path for interval tasks unchanged.

- [ ] **Step 3: Handle `on_demand` in `computeUrgencyScore`**

Add an `on_demand` branch (or early return) using the same `weight * 1000 + priority * 10` formula so any direct caller also gets a sane score.

- [ ] **Step 4: Do not break `describeLastDone`**

`describeLastDone` should still return `'brak historii'` / `'ostatnio: …'` for on-demand tasks when `lastCompletedAt` is null/present. Verify it reads `info.lastCompletedAt` and does not assume `intervalDays` is non-null. If it does, guard with optional chaining.

- [ ] **Step 5: Typecheck**

Run (from `frontend/`): `npm run typecheck`
Expected: any switch/if over `TaskStatus` now needs an `on_demand` case or default. Fix consumers (OverdueView, TodayView, QuickPointsView) in later tasks; only fix `taskStatus.ts` itself here.

- [ ] **Step 6: Lint**

Run (from `frontend/`): `npm run lint`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/lib/taskStatus.ts
git commit -m "feat(status): add neutral on_demand status

on-demand tasks (cadence_type=on_demand) skip date-based overdue math.
Neutral status 'na żądanie' weight 50 (below ok) so they never appear
as overdue in /zalegle but remain selectable in recommendations."
```

---

### Task 5: Update `TaskFormSheet` for cadence choice

**Files:**
- Modify: `frontend/src/views/TaskFormSheet.tsx`

**Interfaces:**
- Consumes: `CadenceType`, `cadenceLabels` from `tasks.ts`.
- Produces: form lets user pick `Zadanie cykliczne` or `Na żądanie`; `interval_days` field shown + required only when `interval`; info text shown when `on_demand`; submit payload carries `cadence_type` and omits/keeps `interval_days` accordingly.

- [ ] **Step 1: Update zod schema**

Locate the schema (lines ~18–29). Replace `interval_days` line and add cadence:

```ts
const taskSchema = z
  .object({
    name: z.string().min(1, 'Podaj nazwę'),
    description: z.string().optional(),
    room: z.string().min(1, 'Wybierz pomieszczenie'),
    category: z.string().min(1, 'Wybierz kategorię'),
    points: z.coerce.number().min(0).max(100),
    task_type: z.enum(['quick', 'normal', 'big', 'seasonal']),
    cadence_type: z.enum(['interval', 'on_demand']).default('interval'),
    interval_days: z.coerce.number().int().min(1).optional(),
    counts_toward_weekly_goal: z.boolean(),
    priority: z.coerce.number().int().min(0).optional(),
    is_active: z.boolean(),
  })
  .refine(
    (data) =>
      data.cadence_type === 'on_demand' ||
      (typeof data.interval_days === 'number' && data.interval_days >= 1),
    {
      message: 'Podaj interwał w dniach (>= 1) dla zadania cyklicznego',
      path: ['interval_days'],
    }
  );
```

- [ ] **Step 2: Update `defaultValues`**

Add `cadence_type: 'interval'` to `defaultValues`. Keep `interval_days: 7` (used only when interval).

- [ ] **Step 3: Watch cadence to conditionally render interval field**

Use `const cadence = form.watch('cadence_type');` near other watchers. Wrap the existing `interval_days` field block so it renders only when `cadence === 'interval'`.

- [ ] **Step 4: Add cadence radio + on-demand info text**

Before the interval field block, add a field-row with two radio-style choices (use existing button/chip pattern from the file, e.g. same style as `preset-chips`):

```tsx
<div className="field-row">
  <label className="field-label">Harmonogram</label>
  <div className="cadence-toggle">
    {(['interval', 'on_demand'] as const).map((value) => (
      <button
        key={value}
        type="button"
        className={`cadence-chip ${cadence === value ? 'is-active' : ''}`}
        onClick={() => form.setValue('cadence_type', value, { shouldValidate: true })}
      >
        {cadenceLabels[value]}
      </button>
    ))}
  </div>
</div>

{cadence === 'on_demand' && (
  <p className="field-hint">
    To zadanie nie będzie liczone jako zaległe na podstawie daty. Nadal może dawać punkty po wykonaniu.
  </p>
)}
```

Add minimal CSS for `.cadence-toggle` / `.cadence-chip` in `frontend/src/index.css` matching existing chip styling (reuse `--radius-pill`, `--space-*` tokens). Keep touch target ≥ 44 px.

- [ ] **Step 5: Adjust submit payload**

Where the payload is built, include cadence and handle interval:

```ts
    cadence_type: values.cadence_type,
    interval_days:
      values.cadence_type === 'interval' ? values.interval_days : null,
```

- [ ] **Step 6: Typecheck + lint + build**

Run (from `frontend/`): `npm run typecheck && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 7: Manual scenario — Scenariusz 2 (create on-demand task)**

Run: `FRONTEND_PORT=5174 ./dev.sh`
1. `/ustawienia/zadania` → add task.
2. Pick `Na żądanie`. Confirm `interval_days` field hidden, info text visible.
3. Save. Confirm task appears in catalog with `na żądanie` badge.
4. On `/`, confirm the new task is **not** shown as overdue.
5. Click `Zrobione` on it. Confirm `task_logs` entry created and points counted this week.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/views/TaskFormSheet.tsx frontend/src/index.css
git commit -m "feat(task-form): cadence choice (cyclic vs on-demand)

Zadanie cykliczne requires interval_days; Na żądanie hides interval
and shows info text. Payload sends cadence_type and nulls interval
for on-demand."
```

---

### Task 6: Create `recommendations.ts` — pure logic engine

**Files:**
- Create: `frontend/src/lib/recommendations.ts`

**Interfaces:**
- Consumes: `Task`, `TaskStatusInfo` / `TaskStatus` (from `taskStatus.ts`), `TaskLog` (from `taskLogs.ts`), `Room` (from `tasks.ts`), `goalProgress` output (from `weekScore.ts`), `filterLogsThisWeek` / `sumPoints` (from `weekScore.ts`).
- Produces:
  - `RecommendationMode` union + `RECOMMENDATION_MODES` array + `getRecommendationModeLabel(mode)`.
  - `Recommendation` object type `{ task, status, score, reasons, room, category, mode }`.
  - `scoreTaskForRecommendation(task, statusInfo, context, mode) → { score, reasons }`.
  - `getRecommendedTasks(tasks, statusMap, logs, context, mode) → Recommendation[]`.
  - `groupRecommendationsByRoom(recommendations, rooms) → Map<roomId, Recommendation[]>`.
  - `getRoomRecommendationSummary(tasks, statusMap, recommendations, rooms) → RoomRecommendationSummary[]`.

**Design rules (no LLM, no randomness, no persistence):**
- Excluded tasks: `archived_at != null`, `is_active === false`, household mismatch (filter upstream via `listTasks` already).
- Already-done-today tasks get a heavy penalty (multiplier or large negative) so they sink in ranking.
- Weights by status (base): `very_overdue` very high, `overdue` high, `should_do` medium-high, `no_history` medium, `soon` low-medium, `ok` low, `on_demand` handled per mode.
- Reasons are short Polish strings from a fixed set: `mocno zaległe`, `zaległe`, `warto zrobić`, `brak historii`, `szybkie zadanie`, `dużo punktów`, `duże zadanie`, `sezonowe`, `zadanie na żądanie`, `brakuje punktów do celu`, `pomieszczenie ma dużo zaległości`, `wykonane dzisiaj` (penalty reason, not shown as positive).

- [ ] **Step 1: Write the module skeleton + types**

```ts
import type { Task, Room } from './tasks';
import type { TaskStatusInfo, TaskStatus } from './taskStatus';
import type { TaskLog } from './taskLogs';

export type RecommendationMode =
  | 'five_minutes'
  | 'fifteen_minutes'
  | 'thirty_minutes'
  | 'max_points'
  | 'most_neglected'
  | 'one_big'
  | 'weekend';

export const RECOMMENDATION_MODES: RecommendationMode[] = [
  'five_minutes',
  'fifteen_minutes',
  'thirty_minutes',
  'max_points',
  'most_neglected',
  'one_big',
  'weekend',
];

const MODE_LABELS: Record<RecommendationMode, string> = {
  five_minutes: 'mam 5 minut',
  fifteen_minutes: 'mam 15 minut',
  thirty_minutes: 'mam 30 minut',
  max_points: 'chcę nabić punkty',
  most_neglected: 'chcę ogarnąć najbardziej zaniedbane',
  one_big: 'chcę jedno większe zadanie',
  weekend: 'weekend',
};

export function getRecommendationModeLabel(mode: RecommendationMode): string {
  return MODE_LABELS[mode];
}

export interface RecommendationContext {
  weekStart: string; // yyyy-MM-dd
  goalTarget: number | null; // null = no goal set
  currentPoints: number; // household points this week (from points_snapshot)
  roomBacklog: Record<string, RoomBacklogCounts>; // by roomId
  doneTodayTaskIds: Set<string>;
}

export interface RoomBacklogCounts {
  veryOverdue: number;
  overdue: number; // includes should_do
  noHistory: number;
  quick: number;
  active: number;
}

export interface Recommendation {
  task: Task;
  status: TaskStatus;
  statusInfo: TaskStatusInfo;
  score: number;
  reasons: string[];
  room: Room | null;
  category: { id: string; name: string; kind: string } | null;
  mode: RecommendationMode;
}

export interface RoomRecommendationSummary {
  room: Room;
  activeTasks: number;
  needsAttention: number;
  veryOverdue: number;
  noHistory: number;
  quick: number;
  topRecommendation: Recommendation | null;
}
```

- [ ] **Step 2: Implement `scoreTaskForRecommendation`**

Weight table + mode adjustments. Pseudocode → real code:

```ts
const STATUS_BASE_WEIGHT: Record<TaskStatus, number> = {
  very_overdue: 1000,
  overdue: 600,
  should_do: 400,
  no_history: 300,
  soon: 200,
  ok: 100,
  on_demand: 50,
};

const TASK_TYPE_BOOST: Record<Task['task_type'], number> = {
  quick: 10,
  normal: 5,
  big: 0,
  seasonal: 0,
};

export function scoreTaskForRecommendation(
  task: Task,
  statusInfo: TaskStatusInfo,
  context: RecommendationContext,
  mode: RecommendationMode
): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const isOnDemand = task.cadence_type === 'on_demand';
  const isDoneToday = context.doneTodayTaskIds.has(task.id);

  let score = STATUS_BASE_WEIGHT[statusInfo.status] ?? 0;

  // Status reasons (Polish, fixed set).
  switch (statusInfo.status) {
    case 'very_overdue': reasons.push('mocno zaległe'); break;
    case 'overdue': reasons.push('zaległe'); break;
    case 'should_do': reasons.push('warto zrobić'); break;
    case 'no_history': reasons.push('brak historii'); break;
    default: break;
  }
  if (isOnDemand) reasons.push('zadanie na żądanie');

  // Points factor (mode-aware).
  const pointsBoost = Math.min(task.points, 50) * 2;
  score += pointsBoost;
  if (task.points >= 5) reasons.push('dużo punktów');

  // Room backlog factor.
  const roomCounts = task.room ? context.roomBacklog[task.room] : undefined;
  if (roomCounts) {
    const backlogBoost =
      roomCounts.veryOverdue * 40 +
      roomCounts.overdue * 20 +
      roomCounts.noHistory * 10;
    score += Math.min(backlogBoost, 300);
    if (roomCounts.veryOverdue + roomCounts.overdue >= 3) {
      reasons.push('pomieszczenie ma dużo zaległości');
    }
  }

  // Mode-specific shaping.
  score += applyModeWeights(task, statusInfo, context, mode, reasons);

  // Type reason tags.
  if (task.task_type === 'quick') reasons.push('szybkie zadanie');
  if (task.task_type === 'big') reasons.push('duże zadanie');
  if (task.task_type === 'seasonal') reasons.push('sezonowe');

  // Done-today heavy penalty (sink in ranking, keep selectable).
  if (isDoneToday) {
    score -= 1500;
    reasons.push('wykonane dzisiaj');
  }

  return { score: Math.max(0, score), reasons: dedupe(reasons) };
}
```

- [ ] **Step 3: Implement `applyModeWeights` helper**

```ts
function applyModeWeights(
  task: Task,
  statusInfo: TaskStatusInfo,
  context: RecommendationContext,
  mode: RecommendationMode,
  reasons: string[]
): number {
  const isOnDemand = task.cadence_type === 'on_demand';
  const isQuick = task.task_type === 'quick';
  const isBig = task.task_type === 'big';
  const isSeasonal = task.task_type === 'seasonal';

  switch (mode) {
    case 'five_minutes': {
      if (!isQuick) return -300; // prefer quick heavily
      if (isOnDemand) return -50; // only quick on-demand allowed
      return 0;
    }
    case 'fifteen_minutes': {
      let s = 0;
      if (isQuick) s += 80;
      // allow one big-ish if urgent
      if (isBig && (statusInfo.status === 'overdue' || statusInfo.status === 'very_overdue')) s += 100;
      return s;
    }
    case 'thirty_minutes': {
      let s = 0;
      if (task.task_type === 'normal') s += 60;
      if (isBig && (statusInfo.status === 'overdue' || statusInfo.status === 'very_overdue')) s += 120;
      if (isQuick) s += 20;
      return s;
    }
    case 'max_points': {
      const missing =
        context.goalTarget != null
          ? Math.max(0, context.goalTarget - context.currentPoints)
          : null;
      if (missing != null && missing > 0) {
        reasons.push('brakuje punktów do celu');
        return Math.min(task.points, missing) * 5;
      }
      return task.points * 2;
    }
    case 'most_neglected': {
      if (statusInfo.status === 'very_overdue') return 400;
      if (statusInfo.status === 'overdue') return 250;
      if (statusInfo.status === 'no_history') return 120;
      if (statusInfo.status === 'ok') return -400; // mostly exclude ok
      return 0;
    }
    case 'one_big': {
      if (isBig) return 300;
      if (isSeasonal) return 150;
      if (isOnDemand && task.points >= 5) return 120;
      if (isQuick) return -300; // do not top with quick
      return -100;
    }
    case 'weekend': {
      let s = 0;
      if (isBig) s += 150;
      if (isSeasonal) s += 120;
      if (statusInfo.status === 'overdue' || statusInfo.status === 'very_overdue') s += 120;
      if (isQuick) s -= 80; // do not dominate with quick
      return s;
    }
    default:
      return 0;
  }
}
```

- [ ] **Step 4: Implement `getRecommendedTasks`**

```ts
export function getRecommendedTasks(
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  logs: TaskLog[],
  context: RecommendationContext,
  mode: RecommendationMode,
  limit = 10
): Recommendation[] {
  const ranked = tasks
    .filter((t) => t.is_active !== false && !t.archived_at)
    .map((task) => {
      const statusInfo = statusMap.get(task.id);
      if (!statusInfo) return null;
      const { score, reasons } = scoreTaskForRecommendation(
        task,
        statusInfo,
        context,
        mode
      );
      const rec: Recommendation = {
        task,
        status: statusInfo.status,
        statusInfo,
        score,
        reasons,
        room: (task.expand?.room ?? null) as Room | null,
        category: task.expand?.category
          ? {
              id: task.expand.category.id,
              name: task.expand.category.name,
              kind: task.expand.category.kind,
            }
          : null,
        mode,
      };
      return rec;
    })
    .filter((r): r is Recommendation => r !== null)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      // tie-break: urgency then points then name (Polish locale)
      if (b.statusInfo.urgencyScore !== a.statusInfo.urgencyScore)
        return b.statusInfo.urgencyScore - a.statusInfo.urgencyScore;
      if (b.task.points !== a.task.points) return b.task.points - a.task.points;
      return a.task.name.localeCompare(b.task.name, 'pl');
    });

  return ranked.slice(0, limit);
}
```

- [ ] **Step 5: Implement `groupRecommendationsByRoom`**

```ts
export function groupRecommendationsByRoom(
  recommendations: Recommendation[],
  rooms: Room[]
): Map<string, Recommendation[]> {
  const byRoom = new Map<string, Recommendation[]>();
  for (const r of recommendations) {
    const roomId = r.room?.id ?? '__no_room';
    if (!byRoom.has(roomId)) byRoom.set(roomId, []);
    byRoom.get(roomId)!.push(r);
  }
  // ensure every active room appears (empty list) so UI is stable
  for (const room of rooms) {
    if (!byRoom.has(room.id)) byRoom.set(room.id, []);
  }
  return byRoom;
}
```

- [ ] **Step 6: Implement `getRoomRecommendationSummary`**

```ts
export function getRoomRecommendationSummary(
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  recommendations: Recommendation[],
  rooms: Room[]
): RoomRecommendationSummary[] {
  const topByRoom = new Map<string, Recommendation>();
  for (const r of recommendations) {
    if (!r.room) continue;
    const cur = topByRoom.get(r.room.id);
    if (!cur || r.score > cur.score) topByRoom.set(r.room.id, r);
  }

  const summaries = rooms.map((room) => {
    const roomTasks = tasks.filter(
      (t) => t.is_active !== false && !t.archived_at && t.expand?.room?.id === room.id
    );
    let veryOverdue = 0,
      needsAttention = 0,
      noHistory = 0,
      quick = 0;
    for (const t of roomTasks) {
      const s = statusMap.get(t.id)?.status;
      if (s === 'very_overdue') { veryOverdue++; needsAttention++; }
      else if (s === 'overdue' || s === 'should_do') needsAttention++;
      else if (s === 'no_history') noHistory++;
      if (t.task_type === 'quick') quick++;
    }
    return {
      room,
      activeTasks: roomTasks.length,
      needsAttention,
      veryOverdue,
      noHistory,
      quick,
      topRecommendation: topByRoom.get(room.id) ?? null,
    };
  });

  // Sort: most very_overdue, then needsAttention, then noHistory, then alpha.
  summaries.sort(
    (a, b) =>
      b.veryOverdue - a.veryOverdue ||
      b.needsAttention - a.needsAttention ||
      b.noHistory - a.noHistory ||
      a.room.name.localeCompare(b.room.name, 'pl')
  );
  return summaries;
}
```

- [ ] **Step 7: Add `dedupe` helper + context builder**

```ts
function dedupe(arr: string[]): string[] {
  return Array.from(new Set(arr));
}

export function buildRoomBacklog(
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>
): Record<string, RoomBacklogCounts> {
  const out: Record<string, RoomBacklogCounts> = {};
  for (const t of tasks) {
    if (t.is_active === false || t.archived_at) continue;
    const roomId = t.expand?.room?.id;
    if (!roomId) continue;
    if (!out[roomId]) {
      out[roomId] = { veryOverdue: 0, overdue: 0, noHistory: 0, quick: 0, active: 0 };
    }
    const c = out[roomId];
    c.active++;
    const s = statusMap.get(t.id)?.status;
    if (s === 'very_overdue') c.veryOverdue++;
    else if (s === 'overdue' || s === 'should_do') c.overdue++;
    else if (s === 'no_history') c.noHistory++;
    if (t.task_type === 'quick') c.quick++;
  }
  return out;
}
```

- [ ] **Step 8: Typecheck + lint**

Run (from `frontend/`): `npm run typecheck && npm run lint`
Expected: PASS. Fix any unused import / type drift.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/lib/recommendations.ts
git commit -m "feat(recommendations): pure deterministic engine (7 modes)

No LLM, no randomness, no persistence. Status+points+room-backlog+
mode weights produce ranked Recommendations with Polish reasons.
Modes: 5/15/30 min, max points, most neglected, one big, weekend.
On-demand tasks scored per mode, never as overdue."
```

---

### Task 7: Build `DashboardView` + components

**Files:**
- Create: `frontend/src/components/WeeklyPointsSummary.tsx`
- Create: `frontend/src/components/RecommendationModeSwitcher.tsx`
- Create: `frontend/src/components/RecommendationCard.tsx`
- Create: `frontend/src/components/RoomsDashboardSection.tsx`
- Create: `frontend/src/views/DashboardView.tsx`

**Interfaces:**
- Consumes: `useTasks`, `useTaskLogs`, `useHouseholdMembers`, `useWeeklyGoal`, `useCreateTaskLog`, `buildTaskStatusMap`, `getRecommendedTasks`, `groupRecommendationsByRoom`, `getRoomRecommendationSummary`, `buildRoomBacklog`, `weekScore` helpers, `RECOMMENDATION_MODES`, `getRecommendationModeLabel`, `cadenceShortLabels`, `describeCadence`, `taskTypeLabels`, `TASK_STATUS_LABELS`.
- Produces: default export `DashboardView({ householdId, userId, onNavigate })`.

- [ ] **Step 1: `WeeklyPointsSummary`**

Props: `{ householdId, weekStart, weekStartLabel, goal, members, logsThisWeek }`.
Renders:
- Goal block: if `goal?.target_points` → `Cel: {target} pkt`, progress bar `current / target`, remaining or surplus text. Else → `Nie ustawiono celu tygodniowego` + button linking to `/tydzien` (via `onNavigate`).
- Members block: `scorePerUser(logsThisWeek, members)` → for each, label `Ty` if id===userId else member name (or `Druga osoba` when exactly 2 members and other has no display name), show points via `formatPoints`. Users with 0 points still listed.
Use `points_snapshot` via `sumPoints(filterLogsThisWeek(...))`. Use cream-card tokens, simple CSS bar (no Recharts).

- [ ] **Step 2: `RecommendationModeSwitcher`**

Props: `{ value, onChange }`. Renders horizontal chip list of `RECOMMENDATION_MODES` with `getRecommendationModeLabel`. Scrollable horizontally without page overflow (`overflow-x: auto` on container, chips `flex-shrink: 0`). Touch target ≥ 44 px.

- [ ] **Step 3: `RecommendationCard`**

Props: `{ recommendation, onComplete, isCompleting }`. Renders task name, room name, category name, status label (`TASK_STATUS_LABELS[status]`), points (`formatPoints`), task type label, interval/cadence (`describeCadence` or `cadenceShortLabels`), reasons as small chips, and a primary `Zrobione` button (Check icon). Long-text safe: `overflow-wrap: anywhere` on names/reasons. Do **not** render numeric `score`.

- [ ] **Step 4: `RoomsDashboardSection`**

Props: `{ summaries, onSelectTask }`. For each `RoomRecommendationSummary` render room name + counts (active, needsAttention, veryOverdue, noHistory, quick) + top recommendation (compact: name + status + points). No full room detail (Etap 10). Keep counts as small pills, no heavy tables.

- [ ] **Step 5: `DashboardView` container**

```tsx
export default function DashboardView({
  householdId,
  userId,
  onNavigate,
}: DashboardViewProps) {
  const [mode, setMode] = useState<RecommendationMode>('five_minutes');
  const now = new Date();
  const weekStart = getWeekStart(now);
  const weekRange = getWeekDateRange(now);
  const tasksQ = useTasks(householdId);
  const logsQ = useTaskLogs({ household: householdId });
  const membersQ = useHouseholdMembers(householdId);
  const goalQ = useWeeklyGoal(householdId, weekRange.dateFrom);
  const createLog = useCreateTaskLog();

  const tasks = tasksQ.data ?? [];
  const logs = logsQ.data ?? [];
  const members = membersQ.data ?? [];
  const goal = goalQ.data ?? null;

  const statusMap = useMemo(
    () => buildTaskStatusMap(tasks, logs, now),
    [tasks, logs]
  );
  const logsThisWeek = useMemo(
    () => filterLogsThisWeek(logs, now),
    [logs]
  );
  const currentPoints = useMemo(() => sumPoints(logsThisWeek), [logsThisWeek]);
  const goalTarget = goal?.target_points ?? null;
  const rooms = useMemo(() => uniqueActiveRooms(tasks), [tasks]);

  const roomBacklog = useMemo(
    () => buildRoomBacklog(tasks, statusMap),
    [tasks, statusMap]
  );

  const doneTodayTaskIds = useMemo(
    () => new Set(logs.filter(isLogFromToday(now)).map((l) => l.task)),
    [logs]
  );

  const context: RecommendationContext = {
    weekStart,
    goalTarget,
    currentPoints,
    roomBacklog,
    doneTodayTaskIds,
  };

  const recommendations = useMemo(
    () => getRecommendedTasks(tasks, statusMap, logs, context, mode),
    [tasks, statusMap, logs, context, mode]
  );
  const roomSummaries = useMemo(
    () => getRoomRecommendationSummary(tasks, statusMap, recommendations, rooms),
    [tasks, statusMap, recommendations, rooms]
  );

  async function handleComplete(task: Task) {
    const today = format(now, "yyyy-MM-dd'T'00:00:00.000X");
    await createLog.mutateAsync({
      household: householdId,
      task: task.id,
      completed_at: today,
      points_snapshot: task.points,
      task_name_snapshot: task.name,
      note: '',
    });
    // react-query invalidation (taskLogsKeys.all) triggers refetch of logs,
    // which cascades to statusMap, currentPoints, recommendations, roomSummaries.
  }

  return ( /* layout below */ );
}
```

Layout (mobile-first, bottom-nav safe):
- `<h1>` `Co zrobić teraz?`
- Short paragraph: `Wybierz tryb, a HomeScore podpowie zadania na podstawie statusów, punktów i pomieszczeń.`
- `<WeeklyPointsSummary ... />`
- `<RecommendationModeSwitcher value={mode} onChange={setMode} />`
- Recommendations list: `recommendations.map(r => <RecommendationCard ... />)` or empty state `Brak rekomendacji w tym trybie.` + button to `/ustawienia/zadania`.
- `<RoomsDashboardSection summaries={roomSummaries} />`
- Quick access: top N active tasks (reuse simple list) with `Zrobione`.
- Link `Pełny tydzień →` to `/tydzien` via `onNavigate('/tydzien')`.
- Wrapper has bottom padding `var(--space-xxl)` so fixed mobile nav never covers content.

Helpers `uniqueActiveRooms`, `isLogFromToday` — add small inline helpers in this file (or `weekScore.ts` if reused). `isLogFromToday` compares `completed_at` date to today's date in `yyyy-MM-dd`.

- [ ] **Step 6: Wire styles in `index.css`**

Add classes for chips, progress bar, reason chips, room pills. Reuse existing tokens (`--color-*`, `--radius-*`, `--space-*`). No new brand color, no heavy shadow. Ensure `overflow-wrap: anywhere` on task/room/reason text.

- [ ] **Step 7: Typecheck + lint + build**

Run (from `frontend/`): `npm run typecheck && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/components/WeeklyPointsSummary.tsx \
        frontend/src/components/RecommendationModeSwitcher.tsx \
        frontend/src/components/RecommendationCard.tsx \
        frontend/src/components/RoomsDashboardSection.tsx \
        frontend/src/views/DashboardView.tsx \
        frontend/src/index.css
git commit -m "feat(dashboard): operational / with recommendations engine

Co zrobić teraz? dashboard: weekly points summary, 7-mode switcher,
ranked recommendation cards, rooms section, quick access, /tydzien link.
Zrobione writes task_log; react-query cascade refreshes all derived data."
```

---

### Task 8: Route `/` → `DashboardView`, keep `TodayView` at `/dzisiaj`

**Files:**
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Add `/dzisiaj` route mapping TodayView, point `/` to DashboardView**

In the route table inside `App.tsx`, add an entry for `/dzisiaj` (label `Dzisiaj`, maps to `TodayView`) — non-breaking fallback. Change the `/` entry to render `<DashboardView householdId={...} userId={...} onNavigate={navigate} />`.

- [ ] **Step 2: Update route metadata for `/`**

Update the `/` entry's `title` / `eyebrow` / `summary` to reflect the dashboard (e.g. eyebrow `Pulpit`, title `Co zrobić teraz?`). Keep nav icon.

- [ ] **Step 3: Typecheck + lint + build**

Run (from `frontend/`): `npm run typecheck && npm run lint && npm run build`
Expected: PASS.

- [ ] **Step 4: Manual check**

`/` loads dashboard. `/dzisiaj` loads the old TodayView. Mobile bottom nav unchanged (fixed, icon-only).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/App.tsx
git commit -m "feat(routing): / is dashboard, /dzisiaj keeps old today view

Non-breaking: old TodayView reachable at /dzisiaj. Bottom mobile nav
unchanged (fixed, icon-only, no labels)."
```

---

### Task 9: Exclude on-demand from overdue sections

**Files:**
- Modify: `frontend/src/views/OverdueView.tsx`

- [ ] **Step 1: Filter out on-demand tasks**

Where `OverdueView` builds its sections via `pickBy(statuses)`, exclude tasks whose `cadence_type === 'on_demand'` (they carry status `on_demand`, which is not in `OVERDUE_STATUSES`, so they are already excluded — but add an explicit guard for safety + clarity):

```ts
const visibleTasks = tasks.filter((t) => t.cadence_type !== 'on_demand');
```

Feed `visibleTasks` (not `tasks`) into status map + section builders.

- [ ] **Step 2: Typecheck + lint**

Run (from `frontend/`): `npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 3: Manual check**

On `/zalegle`, an on-demand task does not appear in `mocno zaległe` / `zaległe` / `warto zrobić` / `brak historii`.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/views/OverdueView.tsx
git commit -m "feat(overdue): exclude on-demand tasks from overdue sections

on-demand tasks have no date-based cadence; showing them as overdue
would be misleading. Explicit guard in addition to status filtering."
```

---

### Task 10: Decide `/szybkie-punkty` — keep simple

**Files:**
- Possibly modify: `frontend/src/views/QuickPointsView.tsx`

**Decision (documented):** keep `/szybkie-punkty` as the simple quick-task list (status quo). It already filters `task_type === 'quick'` and sorts by urgency. Switching it to the recommendations engine with mode `five_minutes` would add churn for marginal gain, since the engine lives on `/` already. Only change: ensure on-demand tasks appear here only if `task_type === 'quick'` (which the existing filter already guarantees).

- [ ] **Step 1: Verify no change needed**

Run: `rg -n "task_type" frontend/src/views/QuickPointsView.tsx`
Confirm filter is `t.task_type === 'quick'`. If so, no edit required.

- [ ] **Step 2: (Only if filter is different) Add quick-only guard**

```ts
const quickTasks = tasks.filter(
  (t) => t.task_type === 'quick' && t.is_active !== false && !t.archived_at
);
```

- [ ] **Step 3: Commit (only if changed)**

```bash
git add frontend/src/views/QuickPointsView.tsx
git commit -m "chore(quick-points): keep simple quick-task list

Decision: /szybkie-punkty stays a simple filtered list; the
recommendations engine lives on / per Etap 9. No second algorithm."
```

If unchanged, skip the commit and note "no change needed" in the final report.

---

### Task 11: Update documentation

**Files:**
- Modify: `docs/DATA_MODEL.md`
- Modify: `docs/UI_SPEC.md`
- Modify: `docs/RECOMMENDATION_LOGIC.md`
- Modify: `docs/ROADMAP.md` (mark Etap 9 done **only after Task 12 passes**)

- [ ] **Step 1: `DATA_MODEL.md` — document `cadence_type`**

Under `tasks` collection, add field row: `cadence_type` (select `interval` | `on_demand`, required, default `interval` on backfill). Update `interval_days` note: optional; required only when `cadence_type === 'interval'`. Add short paragraph: on-demand tasks are never overdue by date; they still count toward weekly goal when `counts_toward_weekly_goal = true`.

- [ ] **Step 2: `UI_SPEC.md` — document new `/`**

Replace the `/` (Dzisiaj) section with: `/` is the operational dashboard (`DashboardView`): heading `Co zrobić teraz?`, weekly points summary (goal, household, per-member incl. 0-point members, missing/surplus to goal, link to `/tydzien` if no goal), 7-mode switcher (`mam 5 minut` / `mam 15 minut` / `mam 30 minut` / `chcę nabić punkty` / `chcę ogarnąć najbardziej zaniedbane` / `chcę jedno większe zadanie` / `weekend`), recommendation cards (task, room, category, status, points, type, cadence, reasons, `Zrobione`), rooms section (counts + top recommendation per room), quick-access active tasks, link to `/tydzien`. Note old TodayView reachable at `/dzisiaj`. Confirm bottom mobile nav unchanged (fixed, icon-only, no labels). Document `TaskFormSheet` cadence choice.

- [ ] **Step 3: `RECOMMENDATION_LOGIC.md` — document implemented engine**

Replace "planned" wording with implemented: location `frontend/src/lib/recommendations.ts`; pure deterministic; no LLM, no randomness, no persistence. Document:
- Inputs: tasks, statusMap (from `taskStatus.ts`), logs, context (weekStart, goalTarget, currentPoints, roomBacklog, doneTodayTaskIds).
- Status base weights table.
- Scoring factors: status, points, room backlog, mode weights, done-today penalty, type boosts.
- Per-mode behavior (verbatim summary from Task 6 Step 3).
- On-demand handling: neutral status `on_demand` (label `na żądanie`, weight 50); never overdue; selectable in modes per rules; `max_points` and `weekend` and `one_big` may surface high-value on-demand tasks.
- Reasons vocabulary (fixed Polish set).
- Public functions: `getRecommendationModeLabel`, `scoreTaskForRecommendation`, `getRecommendedTasks`, `groupRecommendationsByRoom`, `getRoomRecommendationSummary`, `buildRoomBacklog`.
- Explicit statement: no AI/LLM selects tasks; no charts (Recharts) used.

- [ ] **Step 4: Commit docs (ROADMAP update deferred to Task 12)**

```bash
git add docs/DATA_MODEL.md docs/UI_SPEC.md docs/RECOMMENDATION_LOGIC.md
git commit -m "docs(stage9): cadence_type, new / dashboard, recommendations engine

DATA_MODEL: tasks.cadence_type + interval_days optional.
UI_SPEC: / is operational dashboard with 7 modes + rooms section.
RECOMMENDATION_LOGIC: implemented pure deterministic engine, no LLM,
on-demand handling, mode behaviors, scoring factors, reason vocabulary."
```

---

### Task 12: Validation pass + mark Etap 9 done

**Files:**
- Modify: `docs/ROADMAP.md`

- [ ] **Step 1: Static checks**

```bash
git status --short
bash -n dev.sh
docker compose config
```
Expected: clean status (or only intended changes); `bash -n` no syntax errors; `docker compose config` valid.

- [ ] **Step 2: Frontend checks (from `frontend/`)**

```bash
npm run typecheck
npm run lint
npm run build
```
Expected: all PASS.

- [ ] **Step 3: Run app**

```bash
FRONTEND_PORT=5174 ./dev.sh
```
Expected: PocketBase migrates up cleanly, frontend serves on 5174.

- [ ] **Step 4: HTTP checks**

```bash
curl -fsS http://127.0.0.1:5174/ >/dev/null && echo OK_LANDING
curl -fsS http://127.0.0.1:5174/zalegle >/dev/null && echo OK_OVERDUE
curl -fsS http://127.0.0.1:5174/szybkie-punkty >/dev/null && echo OK_QUICK
curl -fsS http://127.0.0.1:5174/historia >/dev/null && echo OK_HISTORY
curl -fsS http://127.0.0.1:5174/tydzien >/dev/null && echo OK_WEEK
curl -fsS http://127.0.0.1:5174/ustawienia/zadania >/dev/null && echo OK_TASKS_SETTINGS
curl -fsS http://127.0.0.1:8090/api/health >/dev/null && echo OK_PB_HEALTH
```
Note: Vite SPA serves 200 for client routes via index.html fallback; these confirm no server-side 5xx and that routes exist.

- [ ] **Step 5: Manual scenarios**

Run all 8 scenarios from the brief (Scenariusz 1–8): weekly-goal fix, on-demand task, dashboard points, all 7 modes, rooms section, no-LLM check (read `recommendations.ts`), cache refresh after `Zrobione`, mobile 360–390 px (use browser devtools responsive mode — no horizontal overflow, bottom nav does not cover content).

- [ ] **Step 6: Mark Etap 9 done in ROADMAP**

Update `docs/ROADMAP.md`: change Etap 9 status to `zrobione` (only now, after Steps 1–5 pass).

- [ ] **Step 7: Final commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs(roadmap): mark Etap 9 (recommendations) done

Validated: typecheck/lint/build pass, manual scenarios 1-8 pass,
weekly-goal bug fixed, on-demand tasks neutral, 7 recommendation
modes deterministic, no LLM, no Recharts, no Etap 10 scope."
```

- [ ] **Step 8: Write final report**

Produce the report answering every item from the brief's "Raport końcowy" list (what was implemented, files changed, weekly-goal fix confirmed + cause, no duplicates, on-demand implementation + not-overdue, recommendations.ts location, 7 modes, scoring factors, no-LLM confirmation, `/` dashboard contents, `Zrobione` cascade, `/szybkie-punkty` decision, validation commands run, manual scenarios checked, no Etap 10–14 scope, completeness, next suggested task without starting it).

---

## Out of Scope (explicit)

- LLM / AI task selection or descriptions.
- Recharts or any charts.
- Full room detail view (Etap 10).
- Monthly statistics, CSV import, PWA polish, production backup/deploy.

## Self-Review

**Spec coverage:** Weekly-goal bug → Task 1 (+1b fallback). On-demand model + form + status + overdue exclusion → Tasks 2, 3, 4, 5, 9. Recommendations engine (7 modes, scoring, grouping, rooms) → Task 6. Dashboard `/` with points summary, modes, list, rooms, quick access, `/tydzien` link → Task 7. Route swap + non-breaking `/dzisiaj` → Task 8. `/szybkie-punkty` decision → Task 10. Docs → Task 11. Validation + report → Task 12. All brief sections mapped.

**Placeholder scan:** No TBD / TODO / "add appropriate …" left. Every code step shows concrete code or exact shell commands. Where a value depends on an existing literal (e.g. exact `memberRule()` string in stage7 migration), the step instructs reading the source file and copying verbatim.

**Type consistency:** `RecommendationMode`, `Recommendation`, `RecommendationContext`, `RoomRecommendationSummary`, `RoomBacklogCounts` defined once in Task 6 and reused in Task 7. `CadenceType` defined in Task 3, consumed in Tasks 4, 5, 6, 9. `on_demand` added to `TaskStatus` in Task 4, referenced in Tasks 6, 9. Function names (`getRecommendationModeLabel`, `scoreTaskForRecommendation`, `getRecommendedTasks`, `groupRecommendationsByRoom`, `getRoomRecommendationSummary`, `buildRoomBacklog`) match across Task 6 definitions and Task 7 / Task 11 references.

**Scope discipline:** No Recharts, no LLM, no Etap 10 room detail, no new external runtime deps. Optional vitest is explicitly optional and scoped to Task 6 only if the implementer wants it — not required by the brief.
