# Minors Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clear the deferred Minor findings from the Etap 10+11 whole-branch review — widget per-row disable, roomStatus polish, dead comment/slice cleanup, and token-pure room-pill colors.

**Architecture:** Four independent surgical tasks. No new files, no new dependencies, no schema or routing changes. Task 1 hardens the deterministic room-status lib (NaN guard symmetry + O(n) name lookup). Task 2 changes one shared widget interface (global disable → per-row pendingId) and its 4 call sites. Task 3 removes one misleading comment and one redundant slice. Task 4 migrates three CSS rules from literal hex to `color-mix` with design tokens. Each task leaves `typecheck && lint && build` green.

**Tech Stack:** React 19, TypeScript, Vite 7, Tailwind 4, lucide-react, date-fns 4. CSS custom properties (DESIGN-clay.md tokens). No test runner configured; `roomStatus.test.ts` is an optional `node --test` self-check (Node ≥ 22.6 for `--experimental-strip-types`).

## Global Constraints

* Verification for every code task: `cd frontend && npm run typecheck && npm run lint && npm run build`. All must pass. Baseline lint is 0 errors / 44 warnings (43 `react-hooks/exhaustive-deps` from the `x ?? []` memo-deps pattern across 8 views + 1 `react-hooks/incompatible-library` React Compiler skip in `TaskFormSheet.tsx:130`). **M4 is explicitly OUT OF SCOPE** — do not touch the `?? []` pattern or chase those 44 warnings.
* UI copy is Polish (not applicable to these tasks except code comments, which stay English/`ponytail:` style).
* `DESIGN-clay.md` tokens are binding for colors. Use `--color-*` custom properties. No off-palette hex.
* Pure logic lives in `.ts` files (no JSX, no fetch, no LLM). `frontend/src/lib/roomStatus.ts` is deterministic.
* Touch only what each task requires. No drive-by refactors, reformatting, or unrelated cleanup.
* Commit after each task (repo preference). Commit messages use Conventional Commits, Polish body where the feature is Polish.
* `--color-primary` (#0a0a0a) and `--color-error` (#ef4444) are defined in `:root`. `--color-success` / `--color-warning` are NOT in `:root` — they must be used in fallback form `var(--color-success, #22c55e)` / `var(--color-warning, #f59e0b)`.
* The established `color-mix` status-pill pattern (see `index.css:1442-1468`, `1861-1875`) is the reference form for Task 4.

## Out of Scope

* **M4** (`react-hooks/exhaustive-deps` warnings across 8 views) — user decided SKIP. Do not wrap `?? []` in `useMemo`, do not move expressions into memo callbacks, do not edit any view's memo-deps. The 44 warnings are accepted baseline.
* PWA, mobile push, deployment, AI/LLM (all in "Później" per `docs/ROADMAP.md`).

---

## File Structure

* `frontend/src/lib/roomStatus.ts` — deterministic room-status lib (Task 1). Two edits: NaN-guard the `overduePoints` accumulation; prebuild a name map instead of `rooms.find` inside the sort comparator.
* `frontend/src/lib/roomStatus.test.ts` — node:test self-check (Task 1). Add one case for NaN-point guarding.
* `frontend/src/components/dashboard/WidgetTaskRow.tsx` — shared task row (Task 2). Replace global `isPending` prop with per-row `pendingId`.
* `frontend/src/components/dashboard/RecommendationsWidget.tsx` — Task 2 caller.
* `frontend/src/components/dashboard/QuickPointsWidget.tsx` — Task 2 caller.
* `frontend/src/components/dashboard/OverdueWidget.tsx` — Task 2 caller.
* `frontend/src/views/DashboardView.tsx` — Tasks 2 + 3. Pass `pendingId` to the three task widgets; remove redundant `topRecs` slice.
* `frontend/src/components/TaskSearchBox.tsx` — Task 3. Fix misleading "by urgency" comment.
* `frontend/src/index.css` — Task 4. Migrate three `.room-pill.room-status-*` rules to `color-mix`.

---

### Task 1: roomStatus.ts polish — NaN guard + name-lookup map (M1a, M1b)

**Files:**
- Modify: `frontend/src/lib/roomStatus.ts:80` and `:83` (M1a), `:143-151` (M1b)
- Modify: `frontend/src/lib/roomStatus.test.ts` (add one test case)

**Interfaces:**
- Consumes: none new. `getRoomStatus` and `getRoomStatusSummary` signatures unchanged.
- Produces: unchanged public API. No downstream caller needs to change.

- [ ] **Step 1: Add the failing test for the NaN guard**

Append to `frontend/src/lib/roomStatus.test.ts` (after the `overduePoints >= 20` test, before the `one no_history` test):

```ts
test("NaN points are guarded on overduePoints", () => {
  const tasks = [mkTask("t1", "r1", "normal", Number.NaN)];
  const sm = new Map([["t1", info("very_overdue")]]);
  const r = getRoomStatus("r1", tasks, sm, [], NOW);
  assert.equal(r.veryOverdue, 1);
  assert.equal(r.overduePoints, 0);
  assert.equal(r.activePoints, 0);
});
```

- [ ] **Step 2: Apply M1a — NaN-guard both `overduePoints` accumulation sites**

In `frontend/src/lib/roomStatus.ts`, change the two `overduePoints += t.points;` lines inside `getRoomStatus`.

Current (lines 78-83):
```ts
    if (s === "very_overdue") {
      veryOverdue++;
      overduePoints += t.points;
    } else if (s === "overdue") {
      overdue++;
      overduePoints += t.points;
    } else if (s === "no_history") {
```

New:
```ts
    if (s === "very_overdue") {
      veryOverdue++;
      overduePoints += Number.isFinite(t.points) ? t.points : 0;
    } else if (s === "overdue") {
      overdue++;
      overduePoints += Number.isFinite(t.points) ? t.points : 0;
    } else if (s === "no_history") {
```

This mirrors the existing `activePoints` guard two lines above (`activePoints += Number.isFinite(t.points) ? t.points : 0;`).

- [ ] **Step 3: Apply M1b — prebuild a room-name map for the sort comparator**

In `frontend/src/lib/roomStatus.ts`, replace the `out.sort(...)` block in `getRoomStatusSummary`.

Current (lines 143-151):
```ts
  out.sort((a, b) => {
    if (weight[b.status] !== weight[a.status])
      return weight[b.status] - weight[a.status];
    if (b.overduePoints !== a.overduePoints)
      return b.overduePoints - a.overduePoints;
    const an = rooms.find((r) => r.id === a.roomId)?.name ?? "";
    const bn = rooms.find((r) => r.id === b.roomId)?.name ?? "";
    return an.localeCompare(bn, "pl");
  });
  return out;
```

New:
```ts
  const roomNameById = new Map(rooms.map((r) => [r.id, r.name] as const));
  out.sort((a, b) => {
    if (weight[b.status] !== weight[a.status])
      return weight[b.status] - weight[a.status];
    if (b.overduePoints !== a.overduePoints)
      return b.overduePoints - a.overduePoints;
    const an = roomNameById.get(a.roomId) ?? "";
    const bn = roomNameById.get(b.roomId) ?? "";
    return an.localeCompare(bn, "pl");
  });
  return out;
```

Builds the `id → name` map once (O(n)) instead of calling `rooms.find` twice per comparison (was O(n²) on sort). Behavior identical.

- [ ] **Step 4: Verify**

Run:
```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```
Expected: typecheck PASS; lint 0 errors (44 warnings baseline unchanged); build PASS.

Optional (only if Node ≥ 22.6 is available): `node --test --experimental-strip-types frontend/src/lib/roomStatus.test.ts` — all 8 cases pass.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/roomStatus.ts frontend/src/lib/roomStatus.test.ts
git commit -m "fix(stage10): strzeż NaN w overduePoints + mapa nazw w sortowaniu roomStatus"
```

---

### Task 2: WidgetTaskRow per-row pendingId (M5)

**Files:**
- Modify: `frontend/src/components/dashboard/WidgetTaskRow.tsx`
- Modify: `frontend/src/components/dashboard/RecommendationsWidget.tsx`
- Modify: `frontend/src/components/dashboard/QuickPointsWidget.tsx`
- Modify: `frontend/src/components/dashboard/OverdueWidget.tsx`
- Modify: `frontend/src/views/DashboardView.tsx:143-161`

**Interfaces:**
- Consumes: `useCompleteTask` already returns `pendingId: string | null` (`frontend/src/lib/useCompleteTask.ts`). `DashboardView` already reads `complete.pendingId` (used by `TaskSearchBox` and `RoomExpandableCard`).
- Produces: the three dashboard task widgets change their disable prop from `isPending: boolean` (global) to `pendingId: string | null` (per-row). `WidgetTaskRow.disabled` becomes `pendingId === task.id`, matching the `RoomExpandableCard` / `RoomDetailView` per-row pattern.

- [ ] **Step 1: Update `WidgetTaskRow.tsx`**

Change the prop interface and the `disabled` expression.

Current interface (lines 5-12):
```tsx
interface WidgetTaskRowProps {
  task: Task
  roomName?: string | null
  reason?: string | null
  points?: number
  isPending?: boolean
  onComplete: (task: Task) => void
}

export function WidgetTaskRow({
  task,
  roomName,
  reason,
  points,
  isPending,
  onComplete,
}: WidgetTaskRowProps) {
```

New:
```tsx
interface WidgetTaskRowProps {
  task: Task
  roomName?: string | null
  reason?: string | null
  points?: number
  pendingId?: string | null
  onComplete: (task: Task) => void
}

export function WidgetTaskRow({
  task,
  roomName,
  reason,
  points,
  pendingId,
  onComplete,
}: WidgetTaskRowProps) {
```

Current button (line 39):
```tsx
        disabled={isPending}
```

New:
```tsx
        disabled={pendingId === task.id}
```

- [ ] **Step 2: Update `RecommendationsWidget.tsx`**

Change the interface, destructure, and the `<WidgetTaskRow>` prop.

Current interface (lines 6-11):
```tsx
interface Props {
  recommendations: Recommendation[]
  isPending: boolean
  onComplete: (task: Task) => void
  onMore: () => void
}

export function RecommendationsWidget({ recommendations, isPending, onComplete, onMore }: Props) {
```

New:
```tsx
interface Props {
  recommendations: Recommendation[]
  pendingId: string | null
  onComplete: (task: Task) => void
  onMore: () => void
}

export function RecommendationsWidget({ recommendations, pendingId, onComplete, onMore }: Props) {
```

Current `<WidgetTaskRow>` usage (line 32):
```tsx
              isPending={isPending}
```

New:
```tsx
              pendingId={pendingId}
```

- [ ] **Step 3: Update `QuickPointsWidget.tsx`**

Change the interface, destructure, and the `<WidgetTaskRow>` prop.

Current interface (lines 5-10):
```tsx
interface Props {
  tasks: Task[]
  isPending: boolean
  onComplete: (task: Task) => void
  onMore: () => void
}

export function QuickPointsWidget({ tasks, isPending, onComplete, onMore }: Props) {
```

New:
```tsx
interface Props {
  tasks: Task[]
  pendingId: string | null
  onComplete: (task: Task) => void
  onMore: () => void
}

export function QuickPointsWidget({ tasks, pendingId, onComplete, onMore }: Props) {
```

Current `<WidgetTaskRow>` usage (line 31):
```tsx
              isPending={isPending}
```

New:
```tsx
              pendingId={pendingId}
```

- [ ] **Step 4: Update `OverdueWidget.tsx`**

Change the interface, destructure, and the `<WidgetTaskRow>` prop.

Current interface (lines 6-12):
```tsx
interface Props {
  overdueCount: number
  overdueRecommendations: Recommendation[]
  isPending: boolean
  onComplete: (task: Task) => void
  onMore: () => void
}

export function OverdueWidget({
  overdueCount,
  overdueRecommendations,
  isPending,
  onComplete,
  onMore,
}: Props) {
```

New:
```tsx
interface Props {
  overdueCount: number
  overdueRecommendations: Recommendation[]
  pendingId: string | null
  onComplete: (task: Task) => void
  onMore: () => void
}

export function OverdueWidget({
  overdueCount,
  overdueRecommendations,
  pendingId,
  onComplete,
  onMore,
}: Props) {
```

Current `<WidgetTaskRow>` usage (line 42):
```tsx
              isPending={isPending}
```

New:
```tsx
              pendingId={pendingId}
```

- [ ] **Step 5: Update `DashboardView.tsx` — pass `pendingId` to the three widgets**

In `frontend/src/views/DashboardView.tsx`, change the three widget call sites (lines 143-161).

Current:
```tsx
        <RecommendationsWidget
          recommendations={topRecs}
          isPending={complete.isPending}
          onComplete={complete.complete}
          onMore={() => onNavigate('/dzisiaj')}
        />
        <QuickPointsWidget
          tasks={tasks}
          isPending={complete.isPending}
          onComplete={complete.complete}
          onMore={() => onNavigate('/szybkie-punkty')}
        />
        <OverdueWidget
          overdueCount={overdueCount}
          overdueRecommendations={recommendations}
          isPending={complete.isPending}
          onComplete={complete.complete}
          onMore={() => onNavigate('/zalegle')}
        />
```

New:
```tsx
        <RecommendationsWidget
          recommendations={topRecs}
          pendingId={complete.pendingId}
          onComplete={complete.complete}
          onMore={() => onNavigate('/dzisiaj')}
        />
        <QuickPointsWidget
          tasks={tasks}
          pendingId={complete.pendingId}
          onComplete={complete.complete}
          onMore={() => onNavigate('/szybkie-punkty')}
        />
        <OverdueWidget
          overdueCount={overdueCount}
          overdueRecommendations={recommendations}
          pendingId={complete.pendingId}
          onComplete={complete.complete}
          onMore={() => onNavigate('/zalegle')}
        />
```

(Note: `recommendations={topRecs}` stays as-is here — the `topRecs` cleanup is Task 3. `complete.isPending` becomes unused in `DashboardView` after this change; that is fine — `useCompleteTask` still returns it and `TaskSearchBox`/`RoomExpandableCard` use other fields.)

- [ ] **Step 6: Verify**

Run:
```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```
Expected: typecheck PASS; lint 0 errors (44 warnings baseline unchanged — no `exhaustive-deps` change); build PASS.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/components/dashboard/WidgetTaskRow.tsx frontend/src/components/dashboard/RecommendationsWidget.tsx frontend/src/components/dashboard/QuickPointsWidget.tsx frontend/src/components/dashboard/OverdueWidget.tsx frontend/src/views/DashboardView.tsx
git commit -m "fix(stage10): per-row pendingId w widgetach dashboardu zamiast globalnego isPending"
```

---

### Task 3: Cleanup nits — misleading comment + redundant slice (M2, M7)

**Files:**
- Modify: `frontend/src/components/TaskSearchBox.tsx:37`
- Modify: `frontend/src/views/DashboardView.tsx:96` and `:144`

**Interfaces:**
- Consumes: none new.
- Produces: no interface change. `RecommendationsWidget` still receives the full `recommendations` array and slices to 3 internally (it owns the "max 3" contract for that widget, consistent with `OverdueWidget` which also filters+slices internally).

- [ ] **Step 1: Fix the misleading comment in `TaskSearchBox.tsx`**

The `popular` memo filters quick tasks and slices, but applies no urgency sort — the "by urgency" wording is wrong.

Current (line 37):
```ts
    // ponytail: cheap "popular" = quick active tasks by urgency, max 5. No extra query.
```

New:
```ts
    // ponytail: cheap "popular" = quick active tasks, max 5. No extra query.
```

- [ ] **Step 2: Remove the redundant `topRecs` slice in `DashboardView.tsx`**

`DashboardView` slices `recommendations` to 3 into `topRecs`, then `RecommendationsWidget` slices again (`recommendations.slice(0, 3)` at `RecommendationsWidget.tsx:14`). The widget owns its own "max 3" limit; the parent pre-slice is redundant and inconsistent with `OverdueWidget` (which receives the full `recommendations` array and filters internally).

Delete line 96:
```ts
  const topRecs = recommendations.slice(0, 3)
```

Change line 144:
```tsx
          recommendations={topRecs}
```
to:
```tsx
          recommendations={recommendations}
```

- [ ] **Step 3: Verify**

Run:
```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```
Expected: typecheck PASS; lint 0 errors (44 warnings baseline unchanged); build PASS. Confirm `topRecs` has no other references: `rg topRecs frontend/src` returns nothing.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/TaskSearchBox.tsx frontend/src/views/DashboardView.tsx
git commit -m "chore(stage10): popraw komentarz popular + usuń redundantny slice topRecs"
```

---

### Task 4: room-pill color-mix migration (M6)

**Files:**
- Modify: `frontend/src/index.css:1938-1940`

**Interfaces:**
- Consumes: `--color-error` (defined `:root`), `--color-primary` (defined `:root`), `--color-success`/`--color-warning` (NOT in `:root` — fallback form required).
- Produces: visually-equivalent status-pill tints derived from design tokens instead of literal darker hex shades. Same color family, same accessible contrast, no `rgba()`.

- [ ] **Step 1: Replace the three `.room-pill.room-status-*` rules**

Current (lines 1938-1940):
```css
.room-pill.room-status-ok { background: rgba(34,197,94,0.15); color: #15803d; }
.room-pill.room-status-needs_attention { background: rgba(245,158,11,0.15); color: #b45309; }
.room-pill.room-status-neglected { background: rgba(239,68,68,0.15); color: #b91c1c; }
```

New:
```css
.room-pill.room-status-ok {
  background: color-mix(in srgb, var(--color-success, #22c55e) 15%, transparent);
  color: color-mix(in srgb, var(--color-success, #22c55e) 70%, var(--color-primary));
}
.room-pill.room-status-needs_attention {
  background: color-mix(in srgb, var(--color-warning, #f59e0b) 15%, transparent);
  color: color-mix(in srgb, var(--color-warning, #f59e0b) 70%, var(--color-primary));
}
.room-pill.room-status-neglected {
  background: color-mix(in srgb, var(--color-error) 15%, transparent);
  color: color-mix(in srgb, var(--color-error) 70%, var(--color-primary));
}
```

Form matches the established `color-mix` status-pill pattern (`index.css:1442-1468`, `1861-1875`): tint background = `<token> 15% mixed with transparent`, dark text = `<token> 70% mixed with --color-primary`. `--color-success`/`--color-warning` use fallback form because they are not defined in `:root`; `--color-error` is defined so bare form matches its neighbors. `color-mix` 70%-with-primary reproduces the darker accessible text shade the literal hexes (`#15803d`/`#b45309`/`#b91c1c`) provided.

- [ ] **Step 2: Verify**

Run:
```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```
Expected: typecheck PASS; lint 0 errors (44 warnings baseline unchanged); build PASS.

- [ ] **Step 3: Manual visual check (hand to user)**

In the browser, on `Start` and `/pomieszczenia`: room status pills should look the same as before — green `OK`, amber `Do ogarnięcia`, red `Zaniedbane`, readable text on the tinted background. If any pill looks washed out, raise the text-mix percentage (e.g. 75% or 80%) to match the literal-shade contrast.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/index.css
git commit -m "style(stage10): room-pill na color-mix z tokenami DESIGN-clay zamiast literalnych hex"
```

---

## Self-Review

**1. Spec coverage:**
- M1a (overduePoints NaN guard) → Task 1 Step 2. ✓
- M1b (O(n²) `rooms.find` in sort) → Task 1 Step 3. ✓
- M2 (misleading "by urgency" comment) → Task 3 Step 1. ✓
- M5 (WidgetTaskRow global disable) → Task 2. ✓
- M6 (room-pill literal hex) → Task 4. ✓
- M7 (topRecs double-slice) → Task 3 Step 2. ✓
- M4 (exhaustive-deps warnings) → OUT OF SCOPE per user decision, documented in Global Constraints + Out of Scope. ✓

**2. Placeholder scan:** No "TBD"/"add error handling"/"similar to Task N". Every step has exact code. ✓

**3. Type consistency:**
- `WidgetTaskRowProps.isPending: boolean` → `pendingId?: string | null`. The three widget `Props.isPending: boolean` → `pendingId: string | null` (required, since `DashboardView` always passes `complete.pendingId` which is `string | null`). `DashboardView` passes `pendingId={complete.pendingId}` — type `string | null` matches. ✓
- `pendingId === task.id` — `task.id` is `string` (from `Task` in `tasks.ts`), `pendingId` is `string | null | undefined`. Comparison is type-safe; `undefined === string` is `false` (row enabled when no pending), correct. ✓
- Task 3 removes `topRecs`; after removal `recommendations` (type `Recommendation[]`) is passed to `RecommendationsWidget.recommendations: Recommendation[]`. ✓
- Task 4 `color-mix` syntax matches existing rules; all referenced tokens resolve (`--color-error`/`--color-primary` defined, `--color-success`/`--color-warning` have fallbacks). ✓

**Cross-task interaction note:** Task 2 Step 5 edits `DashboardView.tsx` lines 143-161 (widget props). Task 3 Step 2 edits `DashboardView.tsx` line 96 (delete `topRecs`) and line 144 (`recommendations={topRecs}` → `recommendations={recommendations}`). Line 144 is inside the `RecommendationsWidget` block that Task 2 also edits. Execute Task 2 before Task 3 (plan order). After Task 2, line 144 still reads `recommendations={topRecs}`; Task 3 then changes it to `recommendations={recommendations}` and deletes line 96. No conflict — sequential edits, each task's "Current" block reflects the state left by the prior task.

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-07-09-minors-cleanup.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — execute tasks in this session using superpowers:executing-plans, batch execution with checkpoints.

**Which approach?**
