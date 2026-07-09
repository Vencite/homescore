# HomeScore UX Data Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Poprawić czytelność widgetów i list zadań, dodać ikony pomieszczeń i awatary członków, naprawić zapis celu tygodniowego oraz przebudować widok Tydzień pod porównanie domowników.

**Architecture:** Najpierw napraw dane i reguły PocketBase, bo błędne `users.expand` oraz `weekly_goals.week_start` psują kilka ekranów naraz. Potem dodaj małe współdzielone helpery UI dla osoby, pokoju i grupowania zadań, żeby Pulpit, zakładki zadań, Historia i Tydzień używały tych samych zasad. Na końcu dopracuj CSS i dokumenty; bez nowej zależności i bez przebudowy routingu.

**Tech Stack:** React 19, TypeScript, Vite 7, PocketBase JS SDK 0.26, Recharts 3, lucide-react, date-fns 4, CSS custom properties from `DESIGN-clay.md`.

## Global Constraints

* UI copy is Polish.
* `DESIGN-clay.md` tokens are binding: use existing `--color-*`, `--space-*`, `--radius-*`; no arbitrary colors, font weights, shadows, or spacing scales.
* `useCompleteTask` remains the single completion path for all `Zrobione` / `Gotowe` buttons.
* Statistics and chart data helpers live outside JSX, preferably in `frontend/src/lib/statistics.ts` or `frontend/src/lib/weekScore.ts`.
* PocketBase schema changes use versioned migrations under `pocketbase/pb_migrations/`.
* No new frontend dependencies.
* Verification for frontend tasks: `cd frontend && npm run typecheck && npm run lint && npm run build`.
* Baseline lint has warnings unrelated to this plan. Do not chase pre-existing exhaustive-deps or React Compiler warnings unless a touched line creates a new error.
* After migration changes, run `docker compose exec pocketbase /pb/pocketbase migrate up` when PocketBase is running.
* After meaningful code changes, run `codemap --diff` and `graphify update .` when available.
* Commit after each completed implementation task.

---

## File Structure

* `pocketbase/pb_migrations/1783886400_users_avatar_household_visibility.js` — add `users.avatar` file field and allow active household members to view/list each other for expansion.
* `frontend/src/lib/homescore.ts` — extend `AuthUser`; add profile update and avatar URL helper.
* `frontend/src/lib/taskLogs.ts` — keep `expand.user` typing aligned with new `AuthUser`.
* `frontend/src/lib/userDisplay.ts` — new small pure helpers for display name, initials, avatar URL, stable member color.
* `frontend/src/lib/weeklyGoals.ts` — normalize `week_start` for PocketBase date fields and invalidate exact week query.
* `frontend/src/lib/tasks.ts` — include `icon` in `RoomInput`; invalidate active/all room queries consistently.
* `frontend/src/lib/taskGrouping.ts` — new pure helper that groups tasks by room and splits `todo` / `done` using task logs.
* `frontend/src/lib/statistics.ts` and `frontend/src/lib/weekScore.ts` — per-member weekly chart data and color metadata.
* `frontend/src/views/RefCreateSheet.tsx` — room-only icon field in existing room create/edit sheet.
* `frontend/src/views/RoomsManager.tsx` — pass room icon through edit state and show selected icon clearly.
* `frontend/src/components/RoomIcon.tsx` — new tiny presentational room icon badge.
* `frontend/src/components/UserAvatar.tsx` — new tiny presentational member avatar/fallback initials.
* `frontend/src/components/TaskRoomGroup.tsx` — new reusable room group component for task tabs.
* `frontend/src/components/TaskListRow.tsx` — new reusable task row for tab/search contexts; keeps `CompleteButton`.
* `frontend/src/components/dashboard/WidgetTaskRow.tsx` — display room icon and use fixed completion button width.
* `frontend/src/components/dashboard/*.tsx` — pass room data already present on `task.expand.room` instead of only room name when useful.
* `frontend/src/components/charts/WeekPointsChart.tsx` — support member-colored chart mode or replace with a per-member weekly chart component.
* `frontend/src/views/DashboardView.tsx` — widget polish call sites only if props change.
* `frontend/src/views/TodayView.tsx`, `OverdueView.tsx`, `QuickPointsView.tsx`, `RoomDetailView.tsx` — room grouping with `Do zrobienia` and `Zrobione`.
* `frontend/src/views/HistoryView.tsx`, `WeekView.tsx` — user avatar/display labels and weekly member dashboard.
* `frontend/src/index.css` — widget hierarchy, font-weight hierarchy, fixed completion widths, room/user badges, grouped task UI, chart legend.
* `docs/DATA_MODEL.md`, `docs/UI_SPEC.md` — durable docs for avatar, room icons, grouped task lists, weekly comparison dashboard.

---

### Task 1: Fix weekly goal save

**Files:**
- Modify: `frontend/src/lib/weeklyGoals.ts`
- Modify: `frontend/src/views/WeekView.tsx`

**Interfaces:**
- Produces: `toPocketBaseWeekStart(weekStart: string): string`
- Produces: `toWeekStartKey(value: string): string`
- Keeps: `useWeeklyGoal(householdId, weekStart)` and `useUpsertWeeklyGoal(householdId)` public signatures unchanged.

- [ ] **Step 1: Confirm the 400 body before editing**

Run app, open `/tydzien`, submit `30`, and inspect the failing request response. If using console, temporarily change the catch in `GoalEditor` to log the PocketBase error before rethrowing:

```ts
    } catch (error) {
      console.error('weekly goal save failed', error)
      setError('Nie udało się zapisać celu. Spróbuj jeszcze raz.')
    }
```

Expected likely evidence: PocketBase rejects `week_start: "YYYY-MM-DD"` for a `date` field because it expects a datetime string. Remove the temporary `console.error` before committing.

- [ ] **Step 2: Add date normalization helpers**

In `frontend/src/lib/weeklyGoals.ts`, add helpers near the type declarations:

```ts
export function toPocketBaseWeekStart(weekStart: string): string {
  return weekStart.includes(' ') ? weekStart : `${weekStart} 00:00:00.000Z`
}

export function toWeekStartKey(value: string): string {
  return value.slice(0, 10)
}
```

- [ ] **Step 3: Use normalized date on get/create/update**

Change `getWeeklyGoal` and `upsertWeeklyGoal` so equality filters and creates use normalized `week_start`:

```ts
export async function getWeeklyGoal(
  householdId: string,
  weekStart: string,
): Promise<WeeklyGoal | null> {
  const pbWeekStart = toPocketBaseWeekStart(weekStart)
  const list = await pb.collection('weekly_goals').getFullList<WeeklyGoal>({
    filter: pb.filter('household = {:householdId} && week_start = {:weekStart}', {
      householdId,
      weekStart: pbWeekStart,
    }),
    limit: 1,
  })
  return list[0] ?? null
}

export async function upsertWeeklyGoal(input: WeeklyGoalInput): Promise<WeeklyGoal> {
  const weekStart = toPocketBaseWeekStart(input.week_start)
  const existing = await getWeeklyGoal(input.household, weekStart)
  if (existing) {
    return pb.collection('weekly_goals').update<WeeklyGoal>(existing.id, {
      household: input.household,
      week_start: weekStart,
      target_points: input.target_points,
    })
  }
  return pb.collection('weekly_goals').create<WeeklyGoal>({
    ...input,
    week_start: weekStart,
  })
}
```

- [ ] **Step 4: Invalidate the submitted week, not only current week**

Change mutation success to use `input.week_start`:

```ts
export function useUpsertWeeklyGoal(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Omit<WeeklyGoalInput, 'household'>) =>
      upsertWeeklyGoal({ ...input, household: householdId }),
    onSuccess: (_saved, input) => {
      void queryClient.invalidateQueries({
        queryKey: weeklyGoalsKeys.detail(householdId, toWeekStartKey(input.week_start)),
      })
    },
  })
}
```

- [ ] **Step 5: Verify weekly goal create and update**

Run:

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

Manual check: `/tydzien` -> `Ustaw cel` -> save `30`; reload; change to `40`; reload. Expected: no 400, card shows saved target.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/lib/weeklyGoals.ts frontend/src/views/WeekView.tsx
git commit -m "fix: normalize weekly goal dates"
```

---

### Task 2: Household user visibility and avatars

**Files:**
- Create: `pocketbase/pb_migrations/1783886400_users_avatar_household_visibility.js`
- Modify: `frontend/src/lib/homescore.ts`
- Create: `frontend/src/lib/userDisplay.ts`
- Create: `frontend/src/components/UserAvatar.tsx`
- Modify: `frontend/src/lib/taskLogs.ts`

**Interfaces:**
- Produces: `AuthUser.avatar?: string`
- Produces: `getUserAvatarUrl(user?: AuthUser | null): string | null`
- Produces: `getUserDisplayName(user?: Pick<AuthUser, 'name' | 'email'> | null, fallback?: string): string`
- Produces: `<UserAvatar user={user} fallbackLabel={label} size="sm" | "md" />`

- [ ] **Step 1: Add PocketBase migration**

Create a migration with timestamp greater than existing migrations. Add `avatar` file field if missing and relax `users.listRule/viewRule` so active household members can read each other through `household_members`:

```js
/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const users = app.findCollectionByNameOrId('users')

  if (!users.fields.find((field) => field.name === 'avatar')) {
    users.fields.add({
      name: 'avatar',
      type: 'file',
      maxSelect: 1,
      maxSize: 5 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      thumbs: ['80x80f', '160x160f'],
    })
  }

  const householdUserRule =
    'id = @request.auth.id || (' +
    '@request.auth.id != "" && ' +
    '@collection.household_members.user ?= id && ' +
    '@collection.household_members.active = true && ' +
    '@collection.household_members.household ?= @collection.household_members.household && ' +
    '@collection.household_members.user ?= @request.auth.id && ' +
    '@collection.household_members.active = true' +
    ')'

  users.listRule = householdUserRule
  users.viewRule = householdUserRule
  users.updateRule = 'id = @request.auth.id'

  app.save(users)
}, (app) => {
  const users = app.findCollectionByNameOrId('users')
  users.fields.removeByName('avatar')
  users.listRule = 'id = @request.auth.id'
  users.viewRule = 'id = @request.auth.id'
  users.updateRule = 'id = @request.auth.id'
  app.save(users)
})
```

If PocketBase rejects the cross-collection rule syntax, replace only the rule string with the simplest verified equivalent from the admin rule tester; keep behavior: user can view self and active members in the same household.

- [ ] **Step 2: Apply and verify migration**

Run:

```bash
docker compose exec pocketbase /pb/pocketbase migrate up
```

Then open PocketBase Admin UI and verify `users.avatar` exists and `task_logs?expand=user` returns `expand.user.name` for another household member.

- [ ] **Step 3: Extend `AuthUser` and add helpers**

In `frontend/src/lib/homescore.ts`, extend type:

```ts
export type AuthUser = RecordModel & {
  email: string
  name?: string
  avatar?: string
}
```

Add:

```ts
export function getUserAvatarUrl(user?: AuthUser | null): string | null {
  if (!user?.avatar) return null
  return pb.files.getURL(user, user.avatar, { thumb: '80x80f' })
}

export async function updateUserProfile(
  userId: string,
  input: { name?: string; avatar?: File | null },
): Promise<AuthUser> {
  const data = new FormData()
  if (input.name !== undefined) data.set('name', input.name)
  if (input.avatar) data.set('avatar', input.avatar)
  return pb.collection('users').update<AuthUser>(userId, data)
}
```

- [ ] **Step 4: Add display helper**

Create `frontend/src/lib/userDisplay.ts`:

```ts
import type { AuthUser } from './homescore'
import { getUserAvatarUrl } from './homescore'

export const MEMBER_COLORS = ['#0a0a0a', '#ff4d8b', '#1a3a3a', '#b8a4ed', '#ffb084', '#e8b94a'] as const

export function getUserDisplayName(user?: Pick<AuthUser, 'name' | 'email'> | null, fallback = 'Domownik'): string {
  return user?.name?.trim() || user?.email || fallback
}

export function getInitials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean)
  return (parts[0]?.[0] ?? 'D') + (parts[1]?.[0] ?? '')
}

export function getMemberColor(index: number): string {
  return MEMBER_COLORS[index % MEMBER_COLORS.length]
}

export function getDisplayAvatarUrl(user?: AuthUser | null): string | null {
  return getUserAvatarUrl(user)
}
```

- [ ] **Step 5: Add `UserAvatar` component**

Create `frontend/src/components/UserAvatar.tsx`:

```tsx
import type { AuthUser } from '../lib/homescore'
import { getDisplayAvatarUrl, getInitials, getUserDisplayName } from '../lib/userDisplay'

interface UserAvatarProps {
  user?: AuthUser | null
  fallbackLabel?: string
  size?: 'sm' | 'md'
}

export function UserAvatar({ user, fallbackLabel = 'Domownik', size = 'sm' }: UserAvatarProps) {
  const label = getUserDisplayName(user, fallbackLabel)
  const avatarUrl = getDisplayAvatarUrl(user)
  return (
    <span className={`user-avatar user-avatar-${size}`} aria-label={label} title={label}>
      {avatarUrl ? <img src={avatarUrl} alt="" /> : <span aria-hidden="true">{getInitials(label)}</span>}
    </span>
  )
}
```

- [ ] **Step 6: Add CSS**

Add to `frontend/src/index.css` near shared badges:

```css
.user-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  overflow: hidden;
  border: 1px solid var(--color-hairline);
  border-radius: var(--radius-pill);
  background: var(--color-surface-card);
  color: var(--color-ink);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}

.user-avatar-sm { width: 28px; height: 28px; }
.user-avatar-md { width: 40px; height: 40px; }

.user-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
```

- [ ] **Step 7: Verify**

Run migration, frontend checks, and manual API/UI check: other household member no longer appears as raw id in `expand.user`.

- [ ] **Step 8: Commit**

```bash
git add pocketbase/pb_migrations frontend/src/lib/homescore.ts frontend/src/lib/userDisplay.ts frontend/src/components/UserAvatar.tsx frontend/src/lib/taskLogs.ts frontend/src/index.css
git commit -m "feat: add member avatars"
```

---

### Task 3: Room icons in create/edit and task rows

**Files:**
- Modify: `frontend/src/lib/tasks.ts`
- Modify: `frontend/src/views/RefCreateSheet.tsx`
- Modify: `frontend/src/views/RoomsManager.tsx`
- Create: `frontend/src/components/RoomIcon.tsx`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Produces: `RoomInput.icon?: string`
- Produces: `<RoomIcon icon={task.expand?.room?.icon} label={roomName} />`

- [ ] **Step 1: Extend room input type and invalidation**

In `frontend/src/lib/tasks.ts`, add `icon?: string` to `RoomInput`. In `useCreateRoom.onSuccess`, invalidate both active and all rooms:

```ts
void queryClient.invalidateQueries({ queryKey: tasksKeys.rooms(householdId) })
void queryClient.invalidateQueries({ queryKey: ['tasks', 'rooms-all', householdId] })
```

- [ ] **Step 2: Add icon choices**

In `RefCreateSheet.tsx`, define near schema:

```ts
const ROOM_ICON_OPTIONS = ['🧺', '🛁', '🍳', '🛋️', '🛏️', '🚪', '🧹', '🌿', '🐾', '📦']
```

Extend form schema and defaults:

```ts
const refSchema = z.object({
  name: z.string().trim().min(2, 'Nazwa musi mieć co najmniej 2 znaki.'),
  kind: z.enum(['cleaning', 'cooking', 'pets', 'other']).optional(),
  icon: z.string().trim().max(8).optional(),
})
```

- [ ] **Step 3: Render room-only picker**

Inside the form, render only when `type === 'room'`:

```tsx
{type === 'room' ? (
  <fieldset className="icon-picker">
    <legend>Ikona pomieszczenia</legend>
    <div className="icon-picker-grid">
      {ROOM_ICON_OPTIONS.map((icon) => (
        <label key={icon} className="icon-picker-option">
          <input type="radio" value={icon} {...register('icon')} />
          <span>{icon}</span>
        </label>
      ))}
    </div>
  </fieldset>
) : null}
```

- [ ] **Step 4: Submit icon on create/update**

For room update:

```ts
await updateRoom.mutateAsync({
  id: editing.id,
  input: { name: values.name.trim(), icon: values.icon || '' },
})
```

For room create:

```ts
await createRoom.mutateAsync({
  household: householdId,
  name: values.name.trim(),
  icon: values.icon || '',
  sort_order: 0,
  is_active: true,
})
```

- [ ] **Step 5: Add `RoomIcon` component**

Create `frontend/src/components/RoomIcon.tsx`:

```tsx
interface RoomIconProps {
  icon?: string | null
  label?: string | null
}

export function RoomIcon({ icon, label }: RoomIconProps) {
  const text = icon?.trim() || '⌂'
  return (
    <span className="room-icon" aria-label={label ? `Pomieszczenie: ${label}` : 'Pomieszczenie'} title={label ?? undefined}>
      {text}
    </span>
  )
}
```

- [ ] **Step 6: Add CSS**

```css
.room-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  border: 1px solid var(--color-hairline);
  border-radius: var(--radius-md);
  background: var(--color-surface-card);
  font-size: 18px;
}

.icon-picker { border: 0; padding: 0; margin: 0; display: grid; gap: var(--space-xs); }
.icon-picker legend { color: var(--color-body-strong); font-size: 13px; font-weight: 600; }
.icon-picker-grid { display: flex; flex-wrap: wrap; gap: var(--space-xs); }
.icon-picker-option input { position: absolute; opacity: 0; pointer-events: none; }
.icon-picker-option span { display: inline-flex; align-items: center; justify-content: center; width: 42px; height: 42px; border: 1px solid var(--color-hairline); border-radius: var(--radius-md); background: var(--color-canvas); cursor: pointer; }
.icon-picker-option input:checked + span { border-color: var(--color-ink); background: var(--color-surface-card); }
```

- [ ] **Step 7: Verify**

Create room with icon, edit it, reload. Expected: icon persists in settings and is available on `task.expand.room.icon` for tasks in that room.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/lib/tasks.ts frontend/src/views/RefCreateSheet.tsx frontend/src/views/RoomsManager.tsx frontend/src/components/RoomIcon.tsx frontend/src/index.css
git commit -m "feat: add room icons"
```

---

### Task 4: Shared room grouping for task tabs

**Files:**
- Create: `frontend/src/lib/taskGrouping.ts`
- Create: `frontend/src/components/TaskListRow.tsx`
- Create: `frontend/src/components/TaskRoomGroup.tsx`
- Modify: `frontend/src/views/TodayView.tsx`
- Modify: `frontend/src/views/OverdueView.tsx`
- Modify: `frontend/src/views/QuickPointsView.tsx`
- Modify: `frontend/src/views/RoomDetailView.tsx`
- Modify: `frontend/src/components/TaskSearchBox.tsx`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Produces: `groupTasksByRoom(tasks, logs): TaskRoomGroup[]`
- Produces: `<TaskListRow task status done pending undoPending onDone onUndo />`
- Produces: `<TaskRoomGroup group renderTask />`

- [ ] **Step 1: Add pure grouping helper**

Create `frontend/src/lib/taskGrouping.ts`:

```ts
import { getTodayLogId } from './taskStatus'
import type { Task } from './tasks'
import type { TaskLog } from './taskLogs'

export interface GroupedTask extends Task {
  todayLogId: string | null
}

export interface TaskRoomGroup {
  roomId: string
  roomName: string
  roomIcon?: string | null
  todo: GroupedTask[]
  done: GroupedTask[]
}

export function groupTasksByRoom(tasks: Task[], logs: TaskLog[]): TaskRoomGroup[] {
  const groups = new Map<string, TaskRoomGroup>()
  for (const task of tasks) {
    const room = task.expand?.room
    const roomId = room?.id ?? task.room ?? 'bez-pomieszczenia'
    const group = groups.get(roomId) ?? {
      roomId,
      roomName: room?.name ?? 'Bez pomieszczenia',
      roomIcon: room?.icon ?? null,
      todo: [],
      done: [],
    }
    const todayLogId = getTodayLogId(task.id, logs)
    const item = Object.assign(task, { todayLogId })
    if (todayLogId) group.done.push(item)
    else group.todo.push(item)
    groups.set(roomId, group)
  }
  return Array.from(groups.values()).sort((a, b) => a.roomName.localeCompare(b.roomName, 'pl'))
}
```

- [ ] **Step 2: Add shared row component**

Create `frontend/src/components/TaskListRow.tsx` by moving current repeated row markup from task tabs into one component. It must render `RoomIcon`, task name, status/meta, points, and `CompleteButton`.

```tsx
import { CompleteButton } from './CompleteButton'
import { RoomIcon } from './RoomIcon'
import { formatPoints } from '../lib/weekScore'
import type { Task } from '../lib/tasks'

interface TaskListRowProps {
  task: Task
  done: boolean
  pending: boolean
  undoPending: boolean
  onDone: (task: Task) => void
  onUndo: (task: Task) => void
  meta: React.ReactNode
}

export function TaskListRow({ task, done, pending, undoPending, onDone, onUndo, meta }: TaskListRowProps) {
  const room = task.expand?.room
  return (
    <li className="task-item task-item-with-icon">
      <RoomIcon icon={room?.icon} label={room?.name} />
      <div className="task-main">
        <div className="task-headline">
          <h3>{task.name}</h3>
          <span className="points-pill">{formatPoints(task.points)} pkt</span>
        </div>
        {meta}
      </div>
      <CompleteButton
        task={task}
        done={done}
        pending={pending}
        undoPending={undoPending}
        onDone={onDone}
        onUndo={onUndo}
      />
    </li>
  )
}
```

- [ ] **Step 3: Add room group component**

Create `frontend/src/components/TaskRoomGroup.tsx`:

```tsx
import { RoomIcon } from './RoomIcon'
import type { GroupedTask, TaskRoomGroup as TaskRoomGroupData } from '../lib/taskGrouping'

interface TaskRoomGroupProps {
  group: TaskRoomGroupData
  renderTask: (task: GroupedTask) => React.ReactNode
}

export function TaskRoomGroup({ group, renderTask }: TaskRoomGroupProps) {
  return (
    <section className="task-room-group" aria-label={group.roomName}>
      <header className="task-room-head">
        <RoomIcon icon={group.roomIcon} label={group.roomName} />
        <h2>{group.roomName}</h2>
      </header>
      <div className="task-subgroup">
        <h3>Do zrobienia</h3>
        {group.todo.length ? <ul className="task-list">{group.todo.map(renderTask)}</ul> : <p className="catalog-status">Nic do zrobienia.</p>}
      </div>
      <div className="task-subgroup">
        <h3>Zrobione</h3>
        {group.done.length ? <ul className="task-list">{group.done.map(renderTask)}</ul> : <p className="catalog-status">Jeszcze nic dziś nie odznaczono.</p>}
      </div>
    </section>
  )
}
```

- [ ] **Step 4: Convert `TodayView`**

Replace flat task list with `groupTasksByRoom(sortedTasks, logs)` and render `TaskRoomGroup`. Keep existing sorting before grouping and existing `handleUndo`.

- [ ] **Step 5: Convert `QuickPointsView`**

Use the same grouping after quick-task filtering/sorting. Empty state remains unchanged.

- [ ] **Step 6: Convert `OverdueView`**

Keep the existing `showAll` switch and task filtering. Use room groups as the primary layout for the currently visible task set. Keep status pills/meta inside each row so urgency remains visible.

- [ ] **Step 7: Convert `RoomDetailView`**

Because this route already represents one room, replace duplicate `Szybkie` / `Zaległe` / `Większe zadania` task sections with two subgroups: `Do zrobienia` and `Zrobione`. Keep room summary, status card, and recent history.

- [ ] **Step 8: Convert `TaskSearchBox` search results**

Use `TaskListRow` for search result rows so room icon and fixed completion button are consistent.

- [ ] **Step 9: Add grouped task CSS**

Add classes:

```css
.task-room-group { display: grid; gap: var(--space-sm); }
.task-room-head { display: flex; align-items: center; gap: var(--space-sm); }
.task-room-head h2 { margin: 0; color: var(--color-ink); font-size: 18px; font-weight: 600; }
.task-subgroup { display: grid; gap: var(--space-xs); }
.task-subgroup > h3 { margin: 0; color: var(--color-body-strong); font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
.task-item-with-icon { align-items: flex-start; }
```

- [ ] **Step 10: Verify and commit**

Run frontend checks. Manual: `/dzisiaj`, `/zalegle`, `/szybkie-punkty`, `/pomieszczenia/:id`, task search. Expected: room groups with `Do zrobienia` and `Zrobione`, room icons left of names, undo still works.

```bash
git add frontend/src/lib/taskGrouping.ts frontend/src/components/TaskListRow.tsx frontend/src/components/TaskRoomGroup.tsx frontend/src/views/TodayView.tsx frontend/src/views/OverdueView.tsx frontend/src/views/QuickPointsView.tsx frontend/src/views/RoomDetailView.tsx frontend/src/components/TaskSearchBox.tsx frontend/src/index.css
git commit -m "feat: group tasks by room"
```

---

### Task 5: Widget hierarchy, font weights, fixed button width

**Files:**
- Modify: `frontend/src/components/dashboard/WidgetTaskRow.tsx`
- Modify: `frontend/src/components/dashboard/RecommendationsWidget.tsx`
- Modify: `frontend/src/components/dashboard/QuickPointsWidget.tsx`
- Modify: `frontend/src/components/dashboard/OverdueWidget.tsx`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Keeps widget props unless `WidgetTaskRow` needs optional `roomIcon`.
- Produces no new data helpers.

- [ ] **Step 1: Render room icon in widget rows**

In `WidgetTaskRow.tsx`, import `RoomIcon` and render it before `.widget-task-main`:

```tsx
const room = task.expand?.room
<RoomIcon icon={room?.icon} label={roomName ?? room?.name} />
```

- [ ] **Step 2: Make widget headers read as headers**

Adjust CSS:

```css
.dashboard-widget { gap: var(--space-md); }
.widget-head { align-items: flex-start; gap: var(--space-sm); padding-bottom: var(--space-sm); border-bottom: 1px solid var(--color-hairline); }
.widget-head h2 { margin: 0; color: var(--color-ink); font-size: 18px; font-weight: 600; line-height: 1.2; }
.widget-head svg { flex: 0 0 auto; color: var(--color-body-strong); }
.widget-list { gap: var(--space-sm); }
.widget-task-row { align-items: flex-start; gap: var(--space-sm); padding: var(--space-sm) 0; }
.widget-task-name { color: var(--color-body-strong); font-size: 15px; font-weight: 500; line-height: 1.35; }
```

- [ ] **Step 3: Set fixed completion button widths**

Use one width for full buttons and one square width for icon-only widgets:

```css
.today-done { min-width: 118px; justify-content: center; }
.today-done.widget-done { width: 44px; min-width: 44px; padding: 0; }
```

This keeps `Zrobione`, `Gotowe`, and pending labels from shifting list layout while keeping widget icon buttons square.

- [ ] **Step 4: Strengthen section/body hierarchy globally without new scale**

Add or adjust only existing selectors:

```css
.section-label { font-weight: 600; }
.task-headline h3 { color: var(--color-body-strong); font-weight: 500; }
.week-section-head h2, .settings-tile h3, .room-card h2 { font-weight: 600; }
.task-meta, .score-label, .category-name { font-weight: 400; }
```

- [ ] **Step 5: Verify and commit**

Run frontend checks. Manual: Pulpit widgets at mobile and desktop widths. Expected: header/title separation is obvious, task text no longer competes with widget headers, completion buttons do not resize.

```bash
git add frontend/src/components/dashboard/WidgetTaskRow.tsx frontend/src/components/dashboard/RecommendationsWidget.tsx frontend/src/components/dashboard/QuickPointsWidget.tsx frontend/src/components/dashboard/OverdueWidget.tsx frontend/src/index.css
git commit -m "style: clarify widget hierarchy"
```

---

### Task 6: Show member avatars and names in History and member surfaces

**Files:**
- Modify: `frontend/src/views/HistoryView.tsx`
- Modify: `frontend/src/views/WeekView.tsx`
- Modify: `frontend/src/views/DashboardView.tsx`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Consumes: `UserAvatar`, `getUserDisplayName` from Task 2.

- [ ] **Step 1: Replace raw id fallbacks in History**

In history entries, replace:

```ts
const executorLabel = log.expand?.user?.name || log.expand?.user?.email || log.user
```

with:

```ts
const executorLabel = getUserDisplayName(log.expand?.user, 'Domownik')
```

Render avatar next to entry body:

```tsx
<UserAvatar user={log.expand?.user} fallbackLabel={executorLabel} />
```

- [ ] **Step 2: Replace member filter labels**

Where filters use `member.expand?.user?.name || email || member.user`, replace with `getUserDisplayName(member.expand?.user, 'Domownik')`.

- [ ] **Step 3: Add avatars in Week member score list**

Render `<UserAvatar user={member.expand?.user} fallbackLabel={score.userName} />` next to each member score. If `scorePerUser` lacks the user object, pair scores to members by `userId` in `WeekView` before rendering.

- [ ] **Step 4: Add CSS for avatar rows**

```css
.history-entry { align-items: flex-start; }
.history-entry-with-avatar { display: flex; gap: var(--space-sm); }
.user-score-entry { align-items: center; }
.user-score-person { display: flex; align-items: center; gap: var(--space-sm); min-width: 0; }
```

- [ ] **Step 5: Verify and commit**

Manual: log in as user A, inspect logs by user B. Expected: name/avatar/fallback initials, never raw `snto...` ids in visible UI.

```bash
git add frontend/src/views/HistoryView.tsx frontend/src/views/WeekView.tsx frontend/src/index.css
git commit -m "fix: show member names in history"
```

---

### Task 7: Week tab as member comparison dashboard

**Files:**
- Modify: `frontend/src/lib/statistics.ts`
- Modify: `frontend/src/lib/weekScore.ts`
- Modify: `frontend/src/components/charts/WeekPointsChart.tsx`
- Modify: `frontend/src/views/WeekView.tsx`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Produces: `getWeekMemberDailyPoints(logs, members): WeekMemberDayPoint[]`
- Extends: `UserScore` with `color: string`

- [ ] **Step 1: Add member colors to `scorePerUser`**

In `weekScore.ts`, import or duplicate token-aligned color list from `userDisplay.ts`. Extend `UserScore`:

```ts
export interface UserScore {
  userId: string
  userName: string
  points: number
  tasksCount: number
  color: string
}
```

When seeding members, assign `color: getMemberColor(index)`.

- [ ] **Step 2: Add member daily chart data**

In `statistics.ts`, add:

```ts
export interface WeekMemberDayPoint {
  date: string
  label: string
  [userId: string]: string | number
}

export function getWeekMemberDailyPoints(logs: TaskLog[], members: UserScore[]): WeekMemberDayPoint[] {
  const { dateFrom } = getWeekDateRange()
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(new Date(`${dateFrom}T00:00:00`), index)
    return { date: format(date, 'yyyy-MM-dd'), label: format(date, 'EEE', { locale: pl }) }
  })
  return days.map((day) => {
    const row: WeekMemberDayPoint = { date: day.date, label: day.label }
    for (const member of members) row[member.userId] = 0
    for (const log of logs) {
      if (log.completed_at.slice(0, 10) !== day.date) continue
      row[log.user] = Number(row[log.user] ?? 0) + Number(log.points_snapshot || 0)
    }
    return row
  })
}
```

Add required imports: `addDays`, `format`, `pl`, `getWeekDateRange`, `UserScore`, `TaskLog`.

- [ ] **Step 3: Update chart component for multiple member bars**

Change props:

```ts
interface Props {
  data: WeekMemberDayPoint[]
  members: UserScore[]
}
```

Render one `<Bar>` per member:

```tsx
{members.map((member) => (
  <Bar key={member.userId} dataKey={member.userId} name={member.userName} fill={member.color} radius={[6, 6, 0, 0]} maxBarSize={32} />
))}
```

Update tooltip formatter to show member names and points.

- [ ] **Step 4: Reorder WeekView**

Make top of `/tydzien`:
1. summary tiles,
2. member comparison chart (`Punkty domowników`),
3. member score list with avatars,
4. weekly goal,
5. category/month/top task/supporting sections.

Keep existing history and category sections below, not removed.

- [ ] **Step 5: Add legend CSS**

```css
.member-chart-legend { display: flex; flex-wrap: wrap; gap: var(--space-xs); margin: 0; padding: 0; list-style: none; }
.member-chart-legend li { display: inline-flex; align-items: center; gap: 6px; color: var(--color-body); font-size: 13px; }
.member-color-dot { width: 10px; height: 10px; border-radius: var(--radius-pill); }
```

- [ ] **Step 6: Verify and commit**

Run frontend checks. Manual: `/tydzien` with at least two members and logs. Expected: differently colored member bars, totals match member score list, zero-point member still visible.

```bash
git add frontend/src/lib/statistics.ts frontend/src/lib/weekScore.ts frontend/src/components/charts/WeekPointsChart.tsx frontend/src/views/WeekView.tsx frontend/src/index.css
git commit -m "feat: compare members in week view"
```

---

### Task 8: Member avatar edit surface

**Files:**
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/lib/homescore.ts`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Consumes: `updateUserProfile(userId, { name, avatar })`

- [ ] **Step 1: Use the existing settings surface**

`frontend/src/App.tsx` owns `SettingsTiles` and currently shows the informational `Gospodarstwo` tile. Add one compact `Profil` tile/form there. Do not add a new route.

- [ ] **Step 2: Add avatar file input**

Use native file input only:

```tsx
<label className="field">
  <span>Awatar</span>
  <input accept="image/png,image/jpeg,image/webp" type="file" onChange={(event) => setAvatarFile(event.target.files?.[0] ?? null)} />
</label>
```

- [ ] **Step 3: Save through `updateUserProfile`**

On submit:

```ts
await updateUserProfile(user.id, { name: name.trim(), avatar: avatarFile })
await refreshAuth()
```

Then show existing toast/error pattern.

- [ ] **Step 4: Verify and commit**

Manual: upload PNG/WebP/JPEG, reload app, avatar appears in history/week/member surfaces.

```bash
git add frontend/src frontend/src/index.css
git commit -m "feat: edit member avatar"
```

---

### Task 9: Docs, final checks, review

**Files:**
- Modify: `docs/DATA_MODEL.md`
- Modify: `docs/UI_SPEC.md`

**Interfaces:**
- No runtime interfaces.

- [ ] **Step 1: Update data model docs**

In `docs/DATA_MODEL.md`, update:
* `users`: add `avatar`; active household members can view each other enough for names/avatars.
* `rooms`: `icon` is user-editable in room create/edit UI.
* `weekly_goals`: `week_start` is stored as PocketBase date at Monday `00:00:00.000Z`, while UI still displays `yyyy-MM-dd` keys.

- [ ] **Step 2: Update UI spec**

In `docs/UI_SPEC.md`, update:
* Pulpit widgets have stronger header hierarchy and fixed completion button sizing.
* Task tabs group by room and split `Do zrobienia` / `Zrobione`.
* Room settings include icon picker.
* History and member surfaces show avatar/name, not raw user ids.
* Tydzień is primarily household member comparison with colored per-member chart.

- [ ] **Step 3: Run final verification**

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

If migrations changed and PocketBase is running:

```bash
docker compose exec pocketbase /pb/pocketbase migrate up
```

From repo root, when available:

```bash
codemap --diff
graphify update .
```

- [ ] **Step 4: Manual browser checklist**

Check:
* Pulpit widgets: headers are visually distinct; rows have room icons; done buttons do not resize.
* `/dzisiaj`, `/zalegle`, `/szybkie-punkty`, room detail: grouped by room with `Do zrobienia` and `Zrobione`.
* `/tydzien`: weekly goal saves; member chart uses distinct colors; names and avatars render.
* `/historia`: other users show name/avatar instead of raw id.
* Settings rooms: icon create/edit persists.
* Profile/member avatar upload persists after reload.

- [ ] **Step 5: Commit docs and final polish**

```bash
git add docs/DATA_MODEL.md docs/UI_SPEC.md
git commit -m "docs: update ux data contracts"
```

---

## Self-Review Notes

* Coverage: all 9 user requests map to Tasks 1-9.
* Dependency order: weekly/user data fixes first; shared UI helpers before consumers; docs last.
* Scope kept minimal: no new routes; avatar editing uses a compact profile tile in existing settings UI; no new dependencies.
* Known risk: PocketBase cross-collection rule for household-readable `users` must be verified in Admin rule tester because current repo uses string rules and PocketBase rule syntax is strict.
