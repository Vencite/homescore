# Etap 10 + 11 — Dashboard, Pomieszczenia, Wyszukiwanie, Statystyki — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `Start` (`/`) from a long recommendation list into a compact widget dashboard; add a real `Pomieszczenia` list + room detail (`/pomieszczenia/:id`); add a task search; add deterministic room status logic; extend `Tydzień` with statistics and Recharts; and shorten the roadmap so deployment/backup/homelab/reverse-proxy/Tailscale/AI/mobile-push move to "Później" and PWA is the last active stage. No LLM, no PWA work in this iteration.

**Architecture:** This plan bundles two independent, sequentially-committable stages plus one doc task:

- **Etap 10 (Tasks 1–11):** Pure `roomStatus.ts` (deterministic room status `OK` / `Do ogarnięcia` / `Zaniedbane`) + a shared `useCompleteTask` hook (DRY for all `Zrobione` buttons) + a `taskSearch.ts` filter + dashboard widget components + rewrite `DashboardView` + new `RoomsView` + `RoomDetailView` + route/nav wiring. Each task ends with typecheck/lint/build.
- **Etap 11 (Tasks 12–14):** Pure `statistics.ts` aggregations + extend `WeekView` with Recharts (daily points, per-category, neglected rooms, month summary).
- **Roadmap (Task 0, run first):** Rewrite `docs/ROADMAP.md` to the new stage structure so scope is unambiguous before code.

Reuses existing hooks (`useTasks`, `useTaskLogs`, `useCreateTaskLog`, `useHouseholdMembers`, `useWeeklyGoal`, `useUpsertWeeklyGoal`), existing pure modules (`taskStatus.ts`, `recommendations.ts`, `weekScore.ts`), existing UI classes from `index.css` (`.task-item`, `.task-headline`, `.task-meta`, `.points-pill`, `.status-pill`, `.summary-tile`, `.info-card`, `.primary-button`, `.text-button`, `.room-pill`, `.dashboard-*`, `.rec-*`), and existing `RecommendationCard` rendering pattern. No PocketBase migration required (collections `rooms`, `tasks`, `task_logs`, `weekly_goals`, `household_members` already exist per `DATA_MODEL.md`).

**Tech Stack:** React 19 + Vite + TypeScript, @tanstack/react-query 5, PocketBase JS SDK 0.26, date-fns 4, lucide-react, recharts 3 (already in `package.json`), Tailwind 4 + Radix structure. UI copy in Polish.

## Global Constraints

Copied verbatim from the brief, repo contracts, and `DESIGN-clay.md`:

- No LLM / AI for recommendations, room status, or statistics. Everything deterministic and rule-based.
- Reuse existing `Zrobione` action: no duplicated completion code; one `useCompleteTask` hook feeds all buttons. React Query invalidation drives auto-refresh (no manual page reload).
- Dashboard limits: max 3 items per widget section; no full recommendation list or mode switcher on `/`.
- Full lists live only in dedicated views (`Dzisiaj`, `Zaległe`, `Szybkie`, `Pomieszczenia`, room detail, `Historia`).
- `Start`, `Pomieszczenia`, room detail, and search results must all expose a `Zrobione` button.
- Room status logic lives outside JSX (pure `.ts`), is deterministic, and covers: tasks without history, overdue tasks, sum of overdue points, days since last activity in room, available quick tasks, available big tasks.
- Search: by task name, room filter, category filter, size filter (quick/normal/big/seasonal); empty state when nothing matches; no full task list before searching (optional `Popularne`/`Ostatnie` section allowed).
- UI is Polish, mobile-first. Desktop 2–3 columns, mobile 1 column for the dashboard grid.
- Do NOT implement now: PWA, mobile polish as a separate stage, mobile push, VPS deployment, backup, homelab deployment, reverse proxy, Tailscale/LAN, AI/LLM.
- Follow `DESIGN-clay.md` tokens: cream canvas `#fffaf0`, near-black primary `#0a0a0a`, brand palette pink/teal/lavender/peach/ochre/cream-card, radius xs6/sm8/md12/lg16/xl24/pill9999, spacing xxs4–section96, no heavy shadows, no 7th brand color, touch target 44×44 min, no arbitrary inline colors/typography/spacing/radius.
- Use existing CSS classes from `frontend/src/index.css`; add new classes only for genuinely new surfaces (dashboard widget grid, expandable room card, search box, charts) and keep them token-compliant.
- Frontend verification commands run from `frontend/` dir: `npm run typecheck`, `npm run lint`, `npm run build`. All three must pass before a task is marked done.
- Commit after each completed task unless told otherwise (repo preference).
- Do not add a test framework. The single self-check for `roomStatus` uses Node's built-in `node:test` (optional, non-blocking).

## Stop Conditions

Abort and report if any of these is true at implementation time:

1. Repo state contradicts this plan's assumptions (e.g. stages 1–9 not actually done, collections missing fields).
2. `docs/ROADMAP.md` already has the new structure (then skip Task 0).
3. The current `DashboardView` / `recommendations.ts` / `taskStatus.ts` signatures differ from what this plan consumes.
4. `/pomieszczenia` already has a real view (then adapt Task 6 instead of creating fresh).
5. `recharts` import fails at build (then diagnose before continuing Etap 11).
6. Implementing any task would force a PocketBase migration or a large refactor outside this plan's scope.

If triggered: stop, write a report listing the inconsistency, where it was found, possible interpretations, and the decision needed. Do not guess, do not silently work around it.

## File Structure

**Created:**
- `frontend/src/lib/roomStatus.ts` — pure deterministic room status (`RoomStatus = 'ok' | 'needs_attention' | 'neglected'`) + `getRoomStatus` / `getRoomStatusSummary` / `getDaysSinceRoomActivity`.
- `frontend/src/lib/roomStatus.test.ts` — optional `node:test` self-check (non-blocking).
- `frontend/src/lib/useCompleteTask.ts` — shared React hook wrapping `useCreateTaskLog` with pending/success/error state.
- `frontend/src/lib/taskSearch.ts` — pure `filterTasks` by name + room + category + task type.
- `frontend/src/lib/statistics.ts` — pure aggregations: daily week points, month summary, top tasks, neglected rooms ranking.
- `frontend/src/components/dashboard/RecommendationsWidget.tsx`
- `frontend/src/components/dashboard/QuickPointsWidget.tsx`
- `frontend/src/components/dashboard/OverdueWidget.tsx`
- `frontend/src/components/dashboard/WeeklyGoalWidget.tsx`
- `frontend/src/components/dashboard/RoomsSummaryWidget.tsx`
- `frontend/src/components/dashboard/RecentActivityWidget.tsx`
- `frontend/src/components/dashboard/DashboardGrid.tsx`
- `frontend/src/components/dashboard/RoomExpandableCard.tsx`
- `frontend/src/components/TaskSearchBox.tsx`
- `frontend/src/components/charts/WeekPointsChart.tsx`
- `frontend/src/components/charts/CategoryChart.tsx`
- `frontend/src/components/charts/MonthPointsChart.tsx`
- `frontend/src/views/RoomsView.tsx`
- `frontend/src/views/RoomDetailView.tsx`

**Modified:**
- `docs/ROADMAP.md` — rewrite to new stage structure (Task 0).
- `frontend/src/views/DashboardView.tsx` — rewrite from rec list to widget dashboard + search + expandable rooms.
- `frontend/src/views/WeekView.tsx` — add Recharts stats sections + month summary.
- `frontend/src/App.tsx` — rename sidebar label `Pokoje` → `Pomieszczenia`; wire `/pomieszczenia` → `RoomsView`; add `/pomieszczenia/:id` → `RoomDetailView`; update `getActiveRoute` so detail stays highlighted under `Pomieszczenia`.
- `frontend/src/index.css` — add token-compliant classes for widget grid, expandable card, search box, charts. No new colors/radius scales.
- `frontend/AGENTS.md` — note new dashboard/rooms/search scope under Local Contracts once shipped.

**Deleted / replaced inline (not separate files):**
- The old `DashboardView` body (rec list + mode switcher) is replaced; `RecommendationModeSwitcher` stays used only in a future full-recommendations view if one exists. (Current repo has no separate `/rekomendacje` route; the dashboard hosted the switcher. After this plan the switcher is unused on `/` — leave the component file in place but unused, do not delete unless asked.)

---

## Task 0: Rewrite `docs/ROADMAP.md` to the new stage structure

**Files:**
- Modify: `docs/ROADMAP.md`

**Interfaces:** None. Doc-only.

- [ ] **Step 1: Replace the entire file content** with the new structure: Etapy 1–9 unchanged and marked "zrobione"; Etap 10 = "Dashboard, pomieszczenia i wyszukiwanie"; Etap 11 = "Statystyki i wykresy"; Etap 12 = "Mobile polish i PWA" (last active stage); new "Później / parking" section listing deployment na VPS, backup, homelab deployment, reverse proxy, Tailscale/LAN, opcjonalne AI/LLM, mobile push. Remove the old Etapy 13 (backup/homelab) and 14 (AI) from the active sequence — fold them into "Później".

Exact new content from `docs/ROADMAP.md` (replace whole file):

```markdown
# Roadmapa HomeScore

## Etap 1 - Szkielet projektu i dev runner - zrobione

* Struktura repo.
* Frontend React/Vite/TypeScript.
* PocketBase jako usługa dev.
* Docker Compose.
* `./dev.sh`.
* Dokumentacja startowa.
* Minimalny ekran startowy.
* Brak auth i brak logiki biznesowej.

## Etap 2 - Stabilne uruchamianie dev i bazowy layout aplikacji - zrobione

* Sprawdzenie, że projekt uruchamia się czysto w WSL.
* Bazowy layout mobile-first.
* Routing.
* Widoki placeholder: Dzisiaj, Zaległe, Szybkie punkty, Pomieszczenia, Tydzień, Historia, Ustawienia.
* Dolna nawigacja na mobile.
* Prostszy layout desktopowy.
* Nadal bez CRUD i bez auth, chyba że będzie to konieczne do przygotowania tras.

## Etap 3 - PocketBase auth i gospodarstwo domowe - zrobione

* Logowanie użytkowników.
* Rejestracja albo ręczne tworzenie kont.
* Model gospodarstwa domowego.
* Członkostwo użytkowników w gospodarstwie.
* Ochrona tras.
* Logout.
* Brak hardcodowania Bartka i Martyny w logice aplikacji.
* Konta użytkowników tworzone ręcznie w PocketBase.
* Pierwsze gospodarstwo tworzone w aplikacji po pierwszym logowaniu.

## Etap 4 - Model danych i kolekcje PocketBase - zrobione

* Kolekcje: users, households, household_members, rooms, task_categories, tasks, task_logs, weekly_goals.
* Użytkownik widzi tylko dane swojego gospodarstwa.
* Zadania są wspólne dla gospodarstwa.
* Wykonania są przypisane do użytkownika.
* Zwykły użytkownik może dodawać wykonania.
* Edycja struktury zadań może być ograniczona do członków gospodarstwa albo roli admin/owner.
* Migracje lub powtarzalny sposób utworzenia kolekcji.

## Etap 5 - Katalog zadań - zrobione

* Lista, dodawanie i edycja zadań.
* Archiwizacja zadania zamiast twardego usuwania.
* Pomieszczenie, kategoria, punkty, typ i interwał.
* Typy zadań: szybkie, normalne, duże, sezonowe.
* Flaga, czy zadanie liczy się do punktów tygodniowych.
* Flaga, czy zadanie jest aktywne.

## Etap 6 - Historia wykonań - zrobione

* Przycisk `Zrobione`.
* Zapis wykonania do `task_logs`.
* Data wykonania, domyślnie dzisiaj.
* Możliwość ręcznej zmiany daty.
* Osoba wykonująca.
* Punkty zapisane przy wykonaniu.
* Opcjonalna notatka.
* Widok historii.
* Filtrowanie historii po osobie, zadaniu, pomieszczeniu i dacie.
* Usuwanie własnego błędnego wpisu z historii (z potwierdzeniem).
* Reguły `task_logs`: zapis tylko dla aktywnego i niezarchiwizowanego zadania, usuwanie tylko własnego wpisu.

## Etap 7 - Tydzień i punktacja - zrobione

* Widok obecnego tygodnia.
* Punkty per użytkownik.
* Punkty całego gospodarstwa.
* Cel tygodniowy.
* Historia tygodnia.
* Podział punktów według kategorii: sprzątanie, gotowanie/jedzenie, zwierzęta, inne.
* Wynik ogólny i wynik stricte porządkowy.
* Tydzień liczony od poniedziałku do niedzieli.

## Etap 8 - Statusy zadań na podstawie daty - zrobione

* Status każdego zadania liczony deterministycznie.
* Statusy: brak historii, ok, zbliża się, warto zrobić, zaległe, mocno zaległe.
* Status liczony na podstawie ostatniej daty wykonania, interwału zadania, typu zadania i ewentualnego priorytetu.
* Logika wydzielona do testowalnych funkcji.
* Bez LLM do wyliczania statusu.

Przykład dla interwału 7 dni:

* 0-5 dni od wykonania: ok
* 6-7 dni: zbliża się
* 8-10 dni: warto zrobić
* 11-14 dni: zaległe
* 15+ dni: mocno zaległe

## Etap 9 - Rekomendacje `Co zrobić teraz?` - zrobione

* Ekran rekomendacji.
* Tryby: mam 5 minut, mam 15 minut, mam 30 minut, chcę nabić punkty, chcę ogarnąć najbardziej zaniedbane, chcę jedno większe zadanie, weekend.
* Algorytm regułowy i testowalny.
* Czynniki: dni po terminie, punkty, szybkość, rozmiar, zaległości pomieszczenia, brak historii, brakujące punkty do celu tygodniowego.
* Bez LLM do wyboru zadań.

## Etap 10 - Dashboard, pomieszczenia i wyszukiwanie

* Dashboard `Start` jako widgety.
* Kompaktowe `Co zrobić teraz?` (max 3).
* Szybkie punkty (max 3).
* Zaległe (liczba + max 3).
* Cel tygodniowy.
* Ostatnia aktywność (max 5).
* Podsumowanie pomieszczeń.
* Rozwijane pomieszczenia na dashboardzie z odhaczaniem.
* Widok `Pomieszczenia` (lista ze statusem i licznikami).
* Szczegół pomieszczenia `/pomieszczenia/:id`.
* Wyszukiwarka zadań (nazwa, pomieszczenie, kategoria, rozmiar) z odhaczaniem.
* Odhaczanie z dashboardu, pomieszczeń i wyników wyszukiwania bez ręcznego odświeżania.
* Deterministyczne statusy pomieszczeń (`OK`, `Do ogarnięcia`, `Zaniedbane`), logika poza JSX.

## Etap 11 - Statystyki i wykresy

* Recharts.
* Punkty w tygodniu dzień po dniu (poniedziałek–niedziela).
* Punkty użytkowników (ranking lub prosty wynik przy jednym użytkowniku).
* Podział punktów według kategorii.
* Najbardziej zaniedbane pomieszczenia.
* Najczęściej wykonywane zadania.
* Historia miesiąca (suma, liczba zadań, najlepsze dni, wykres).

## Etap 12 - Mobile polish i PWA

* Poprawki mobile.
* Dolna nawigacja, jeśli będzie potrzebna.
* Duże przyciski na mobile.
* Loading states.
* Empty states.
* Toast po wykonaniu zadania.
* Manifest PWA.
* Ikona aplikacji.
* Dodanie do ekranu głównego.
* Podstawowy offline/cache tylko jeśli nie komplikuje aplikacji.

## Później / parking

Nie implementować teraz. Przeniesione z aktywnych etapów technicznych:

* Deployment na VPS.
* Backup `pb_data` i instrukcja przywracania.
* Homelab deployment (produkcyjny Docker Compose, trwały wolumen).
* Reverse proxy (Caddy, Nginx albo Traefik).
* Dostęp przez LAN albo Tailscale.
* Opcjonalne AI / LLM do opisowych porad (algorytm nadal wybiera zadania deterministycznie).
* Mobile push.
```

- [ ] **Step 2: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs: skróć roadmapę, przenieś deploy/backup/AI/push do Później"
```

---

## Task 1: Pure `roomStatus.ts` + self-check

**Files:**
- Create: `frontend/src/lib/roomStatus.ts`
- Create: `frontend/src/lib/roomStatus.test.ts`

**Interfaces:**
- Consumes: `Task` (`tasks.ts`), `TaskLog` (`taskLogs.ts`), `TaskStatusInfo`/`buildTaskStatusMap`/`getTaskLastCompletion` (`taskStatus.ts`), `Room` (`tasks.ts`).
- Produces: `RoomStatus = 'ok' | 'needs_attention' | 'neglected'`, `RoomStatusInfo`, `getRoomStatus(roomId, tasks, statusMap, logs)`, `getRoomStatusSummary(rooms, tasks, statusMap, logs)`, `ROOM_STATUS_LABELS`, `getDaysSinceRoomActivity(roomId, logs)`. Later tasks (dashboard rooms widget, `RoomsView`, `RoomDetailView`, statistics) consume these.

- [ ] **Step 1: Write `frontend/src/lib/roomStatus.ts`**

Deterministic rules (no LLM):
- `neglected` when: `very_overdue >= 1` OR sum of overdue+very_overdue points `>= 20` OR days since last room activity `>= 30` OR (`overdue+very_overdue >= 5`).
- `needs_attention` when: not neglected AND (`overdue+very_overdue >= 1` OR `no_history >= 1` OR `should_do >= 1` OR days since last room activity `>= 14`).
- `ok` otherwise (incl. rooms with only `ok`/`soon`/`on_demand` tasks and recent activity).

```ts
// Etap 10 - deterministyczny status pomieszczenia. Czyste funkcje, bez JSX, bez LLM.
import { differenceInCalendarDays } from 'date-fns'
import type { Task, Room } from './tasks'
import type { TaskLog } from './taskLogs'
import type { TaskStatusInfo, TaskStatus } from './taskStatus'

export type RoomStatus = 'ok' | 'needs_attention' | 'neglected'

export const ROOM_STATUS_LABELS: Record<RoomStatus, string> = {
  ok: 'OK',
  needs_attention: 'Do ogarnięcia',
  neglected: 'Zaniedbane',
}

export interface RoomStatusInfo {
  roomId: string
  status: RoomStatus
  label: string
  activeTasks: number
  veryOverdue: number
  overdue: number
  noHistory: number
  shouldDo: number
  quick: number
  big: number
  overduePoints: number
  activePoints: number
  daysSinceActivity: number | null
  lastActivityAt: string | null
}

const ATTENTION_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set([
  'overdue',
  'very_overdue',
  'should_do',
  'no_history',
])

// Dni od ostatniego completed_at dowolnego logu w pomieszczeniu. null gdy brak logow.
export function getDaysSinceRoomActivity(
  roomId: string,
  logs: TaskLog[],
  now: Date = new Date(),
): { days: number | null; lastActivityAt: string | null } {
  let latest: string | null = null
  for (const log of logs) {
    if (log.expand?.task?.room !== roomId) continue
    if (!log.completed_at) continue
    if (!latest || log.completed_at > latest) latest = log.completed_at
  }
  if (!latest) return { days: null, lastActivityAt: null }
  const parsed = new Date(latest)
  if (Number.isNaN(parsed.getTime())) return { days: null, lastActivityAt: latest }
  const d = differenceInCalendarDays(now, parsed)
  return { days: d < 0 ? 0 : d, lastActivityAt: latest }
}

export function getRoomStatus(
  roomId: string,
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  logs: TaskLog[],
  now: Date = new Date(),
): RoomStatusInfo {
  let activeTasks = 0,
    veryOverdue = 0,
    overdue = 0,
    noHistory = 0,
    shouldDo = 0,
    quick = 0,
    big = 0,
    overduePoints = 0,
    activePoints = 0

  for (const t of tasks) {
    if (t.is_active === false || t.archived_at) continue
    if (t.room !== roomId) continue
    activeTasks++
    activePoints += Number.isFinite(t.points) ? t.points : 0
    if (t.task_type === 'quick') quick++
    if (t.task_type === 'big') big++
    const info = statusMap.get(t.id)
    if (!info) continue
    const s = info.status
    if (s === 'very_overdue') {
      veryOverdue++
      overduePoints += t.points
    } else if (s === 'overdue') {
      overdue++
      overduePoints += t.points
    } else if (s === 'no_history') {
      noHistory++
    } else if (s === 'should_do') {
      shouldDo++
    }
  }

  const { days, lastActivityAt } = getDaysSinceRoomActivity(roomId, logs, now)
  const attentionCount = overdue + veryOverdue + noHistory + shouldDo
  const overdueTotal = overdue + veryOverdue

  let status: RoomStatus = 'ok'
  if (
    veryOverdue >= 1 ||
    overduePoints >= 20 ||
    overdueTotal >= 5 ||
    (days !== null && days >= 30)
  ) {
    status = 'neglected'
  } else if (
    overdueTotal >= 1 ||
    noHistory >= 1 ||
    shouldDo >= 1 ||
    (days !== null && days >= 14)
  ) {
    status = 'needs_attention'
  }

  return {
    roomId,
    status,
    label: ROOM_STATUS_LABELS[status],
    activeTasks,
    veryOverdue,
    overdue,
    noHistory,
    shouldDo,
    quick,
    big,
    overduePoints,
    activePoints,
    daysSinceActivity: days,
    lastActivityAt,
  }
}

export function getRoomStatusSummary(
  rooms: Room[],
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  logs: TaskLog[],
  now: Date = new Date(),
): RoomStatusInfo[] {
  const out = rooms.map((room) => getRoomStatus(room.id, tasks, statusMap, logs, now))
  // Sort: neglected > needs_attention > ok, then more overdue points, then name.
  const weight: Record<RoomStatus, number> = { neglected: 3, needs_attention: 2, ok: 1 }
  out.sort((a, b) => {
    if (weight[b.status] !== weight[a.status]) return weight[b.status] - weight[a.status]
    if (b.overduePoints !== a.overduePoints) return b.overduePoints - a.overduePoints
    const an = rooms.find((r) => r.id === a.roomId)?.name ?? ''
    const bn = rooms.find((r) => r.id === b.roomId)?.name ?? ''
    return an.localeCompare(bn, 'pl')
  })
  return out
}

export function countRoomStatuses(
  summaries: RoomStatusInfo[],
): { ok: number; needsAttention: number; neglected: number } {
  let ok = 0,
    needsAttention = 0,
    neglected = 0
  for (const s of summaries) {
    if (s.status === 'ok') ok++
    else if (s.status === 'needs_attention') needsAttention++
    else neglected++
  }
  return { ok, needsAttention, neglected }
}

// Pomocniczy tekst UI: "ostatnio: dzis / N dni temu / brak aktywnosci".
export function describeRoomActivity(days: number | null): string {
  if (days === null) return 'brak aktywności'
  if (days === 0) return 'ostatnio: dzisiaj'
  if (days === 1) return 'ostatnio: 1 dzień temu'
  return `ostatnio: ${days} dni temu`
}

// Zatrzymanie nieużywanego importu przy czyszczeniu.
export type { TaskStatus }
void (null as unknown as TaskStatus)
void ATTENTION_TASK_STATUSES
```

> Note: `ATTENTION_TASK_STATUSES` is reserved for a future stricter variant; keep it to avoid churn, or delete if lint complains about unused — prefer deleting if flagged. The trailing `void` lines silence unused-export lint; if eslint complains, remove the `TaskStatus` re-export and the `void ATTENTION_TASK_STATUSES` line instead of adding `eslint-disable`.

- [ ] **Step 2: Write `frontend/src/lib/roomStatus.test.ts` (optional, non-blocking)**

Uses Node built-in `node:test`. No framework added. Run is optional (project has no test script).

```ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getRoomStatus, getDaysSinceRoomActivity, ROOM_STATUS_LABELS } from './roomStatus.ts'
import type { Task, Room } from './tasks.ts'
import type { TaskLog } from './taskLogs.ts'
import type { TaskStatusInfo } from './taskStatus.ts'

const NOW = new Date('2026-07-08T00:00:00Z')
const room: Room = { id: 'r1', household: 'h', name: 'Kuchnia', sort_order: 0, is_active: true } as Room

function mkTask(id: string, roomId: string, type: Task['task_type'], points = 1): Task {
  return {
    id, household: 'h', room: roomId, category: 'c', name: id,
    points, task_type: type, cadence_type: 'interval', interval_days: 7,
    counts_toward_weekly_goal: true, is_active: true, created_by: 'u',
  } as Task
}
function info(status: TaskStatusInfo['status']): TaskStatusInfo {
  return {
    status, label: status, lastCompletedAt: null, daysSinceLastDone: null,
    intervalDays: 7, urgencyScore: 0,
  } as TaskStatusInfo
}

test('room with only ok tasks and recent activity is ok', () => {
  const tasks = [mkTask('t1', 'r1', 'normal')]
  const sm = new Map([['t1', info('ok')]])
  const logs = [{ task: 't1', expand: { task: { room: 'r1' } }, completed_at: '2026-07-07T00:00:00Z' } as TaskLog]
  const r = getRoomStatus('r1', tasks, sm, logs, NOW)
  assert.equal(r.status, 'ok')
  assert.equal(r.label, ROOM_STATUS_LABELS.ok)
})

test('one very_overdue -> neglected', () => {
  const tasks = [mkTask('t1', 'r1', 'normal', 3)]
  const sm = new Map([['t1', info('very_overdue')]])
  const r = getRoomStatus('r1', tasks, sm, [], NOW)
  assert.equal(r.status, 'neglected')
  assert.equal(r.veryOverdue, 1)
  assert.equal(r.overduePoints, 3)
})

test('overduePoints >= 20 -> neglected even if no very_overdue', () => {
  const tasks = [mkTask('t1', 'r1', 'normal', 25)]
  const sm = new Map([['t1', info('overdue')]])
  const r = getRoomStatus('r1', tasks, sm, [], NOW)
  assert.equal(r.status, 'neglected')
})

test('one no_history -> needs_attention', () => {
  const tasks = [mkTask('t1', 'r1', 'normal')]
  const sm = new Map([['t1', info('no_history')]])
  const r = getRoomStatus('r1', tasks, sm, [], NOW)
  assert.equal(r.status, 'needs_attention')
})

test('inactivity >= 30 days with ok tasks -> neglected', () => {
  const tasks = [mkTask('t1', 'r1', 'normal')]
  const sm = new Map([['t1', info('ok')]])
  const logs = [{ task: 't1', expand: { task: { room: 'r1' } }, completed_at: '2026-06-01T00:00:00Z' } as TaskLog]
  const r = getRoomStatus('r1', tasks, sm, logs, NOW)
  assert.equal(r.status, 'neglected')
})

test('inactivity 14-29 days with ok tasks -> needs_attention', () => {
  const tasks = [mkTask('t1', 'r1', 'normal')]
  const sm = new Map([['t1', info('ok')]])
  const logs = [{ task: 't1', expand: { task: { room: 'r1' } }, completed_at: '2026-06-25T00:00:00Z' } as TaskLog]
  const r = getRoomStatus('r1', tasks, sm, logs, NOW)
  assert.equal(r.status, 'needs_attention')
})

test('getDaysSinceRoomActivity null when no logs', () => {
  const { days } = getDaysSinceRoomActivity('r1', [], NOW)
  assert.equal(days, null)
})
```

- [ ] **Step 3: Verify (optional self-check + mandatory typecheck)**

```bash
# Optional (Node 20.18+/22 supports --experimental-strip-types). Non-blocking if unavailable:
node --test --experimental-strip-types frontend/src/lib/roomStatus.test.ts
# Mandatory:
cd frontend && npm run typecheck
```
Expected: optional test passes (8 tests); typecheck passes.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/lib/roomStatus.ts frontend/src/lib/roomStatus.test.ts
git commit -m "feat(stage10): dodaj deterministyczny status pomieszczenia (roomStatus)"
```

---

## Task 2: Shared `useCompleteTask` hook

**Files:**
- Create: `frontend/src/lib/useCompleteTask.ts`

**Interfaces:**
- Consumes: `useCreateTaskLog` (`taskLogs.ts`), `Task` (`tasks.ts`).
- Produces: hook `useCompleteTask()` → `{ complete(task): Promise<void>; isPending: boolean; pendingId: string | null; successMsg: string; errorMsg: string; clear(): void }`. Consumed by `DashboardView`, `RoomsView`, `RoomDetailView`, `TaskSearchBox`.

- [ ] **Step 1: Write the hook**

```ts
import { useCallback, useEffect, useState } from 'react'
import { format } from 'date-fns'
import { useCreateTaskLog } from './taskLogs'
import type { Task } from './tasks'

export interface UseCompleteTaskResult {
  complete: (task: Task) => Promise<boolean>
  isPending: boolean
  pendingId: string | null
  successMsg: string
  errorMsg: string
  clear: () => void
}

export function useCompleteTask(householdId: string, userId: string): UseCompleteTaskResult {
  const createLog = useCreateTaskLog()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (!successMsg) return
    const t = window.setTimeout(() => setSuccessMsg(''), 3500)
    return () => window.clearTimeout(t)
  }, [successMsg])

  useEffect(() => {
    if (!errorMsg) return
    const t = window.setTimeout(() => setErrorMsg(''), 3500)
    return () => window.clearTimeout(t)
  }, [errorMsg])

  const complete = useCallback(
    async (task: Task): Promise<boolean> => {
      setPendingId(task.id)
      setErrorMsg('')
      try {
        await createLog.mutateAsync({
          household: householdId,
          task: task.id,
          user: userId,
          completed_at: `${format(new Date(), 'yyyy-MM-dd')}T00:00:00.000Z`,
          points_snapshot: task.points,
          task_name_snapshot: task.name,
        })
        setSuccessMsg(`Zapisano: ${task.name}`)
        return true
      } catch {
        setErrorMsg('Nie udało się zapisać wykonania. Spróbuj ponownie.')
        return false
      } finally {
        setPendingId(null)
      }
    },
    [createLog, householdId, userId],
  )

  const clear = useCallback(() => {
    setSuccessMsg('')
    setErrorMsg('')
  }, [])

  return {
    complete,
    isPending: createLog.isPending,
    pendingId,
    successMsg,
    errorMsg,
    clear,
  }
}
```

- [ ] **Step 2: Verify**

```bash
cd frontend && npm run typecheck && npm run lint
```
Expected: pass.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/lib/useCompleteTask.ts
git commit -m "feat(stage10): współdzielony hook useCompleteTask dla przycisków Zrobione"
```

---

## Task 3: `taskSearch.ts` pure filter

**Files:**
- Create: `frontend/src/lib/taskSearch.ts`

**Interfaces:**
- Consumes: `Task` (`tasks.ts`).
- Produces: `TaskSearchFilters`, `filterTasks(tasks, filters)`, `emptySearchState`. Consumed by `TaskSearchBox`.

- [ ] **Step 1: Write the module**

```ts
import type { Task, TaskType } from './tasks'

export type { TaskType }

export interface TaskSearchFilters {
  query: string
  roomId: string | 'all'
  categoryId: string | 'all'
  taskType: TaskType | 'all'
}

export const EMPTY_SEARCH_FILTERS: TaskSearchFilters = {
  query: '',
  roomId: 'all',
  categoryId: 'all',
  taskType: 'all',
}

export function isSearchActive(filters: TaskSearchFilters): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.roomId !== 'all' ||
    filters.categoryId !== 'all' ||
    filters.taskType !== 'all'
  )
}

export function filterTasks(tasks: Task[], filters: TaskSearchFilters): Task[] {
  const q = filters.query.trim().toLowerCase()
  return tasks.filter((t) => {
    if (t.is_active === false || t.archived_at) return false
    if (q && !t.name.toLowerCase().includes(q) && !(t.description ?? '').toLowerCase().includes(q)) {
      return false
    }
    if (filters.roomId !== 'all' && t.room !== filters.roomId) return false
    if (filters.categoryId !== 'all' && t.category !== filters.categoryId) return false
    if (filters.taskType !== 'all' && t.task_type !== filters.taskType) return false
    return true
  })
}
```

- [ ] **Step 2: Verify**

```bash
cd frontend && npm run typecheck && npm run lint
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/lib/taskSearch.ts
git commit -m "feat(stage10): czysty filtr wyszukiwarki zadań (taskSearch)"
```

---

## Task 4: Dashboard widget components + grid

**Files:**
- Create: `frontend/src/components/dashboard/RecommendationsWidget.tsx`
- Create: `frontend/src/components/dashboard/QuickPointsWidget.tsx`
- Create: `frontend/src/components/dashboard/OverdueWidget.tsx`
- Create: `frontend/src/components/dashboard/WeeklyGoalWidget.tsx`
- Create: `frontend/src/components/dashboard/RoomsSummaryWidget.tsx`
- Create: `frontend/src/components/dashboard/RecentActivityWidget.tsx`
- Create: `frontend/src/components/dashboard/DashboardGrid.tsx`

**Interfaces:**
- Consumes: `Recommendation`, `Task`, `Room`, `TaskLog` types; `useCompleteTask` (Task 2); `formatPoints` (`weekScore.ts`); `taskTypeLabels`, `categoryKindLabels` (`tasks.ts`); `describeLastDone`, `TASK_STATUS_LABELS` (`taskStatus.ts`).
- Produces: widget components each rendering a `.dashboard-widget` card with a header + max-3 list + a `.text-button` link. `DashboardGrid` lays them out with `.dashboard-grid`.

- [ ] **Step 1: Shared task-row helper**

Create `frontend/src/components/dashboard/WidgetTaskRow.tsx`:

```tsx
import { Check } from 'lucide-react'
import { formatPoints } from '../../lib/weekScore'
import type { Task } from '../../lib/tasks'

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
  const p = points ?? task.points
  return (
    <li className="widget-task-row">
      <div className="widget-task-main">
        <p className="widget-task-name">{task.name}</p>
        <ul className="task-meta">
          {roomName ? <li>{roomName}</li> : null}
          {reason ? <li aria-hidden="true">·</li> : null}
          {reason ? <li>{reason}</li> : null}
          <li aria-hidden="true">·</li>
          <li>{formatPoints(p)} pkt</li>
        </ul>
      </div>
      <button
        type="button"
        className="primary-button today-done widget-done"
        onClick={() => onComplete(task)}
        disabled={isPending}
        aria-label={`Zrobione: ${task.name}`}
      >
        <Check size={16} />
      </button>
    </li>
  )
}
```

- [ ] **Step 2: `RecommendationsWidget.tsx`**

```tsx
import { Sparkles } from 'lucide-react'
import type { Recommendation } from '../../lib/recommendations'
import type { Task } from '../../lib/tasks'
import { WidgetTaskRow } from './WidgetTaskRow'

interface Props {
  recommendations: Recommendation[]
  isPending: boolean
  onComplete: (task: Task) => void
  onMore: () => void
}

export function RecommendationsWidget({ recommendations, isPending, onComplete, onMore }: Props) {
  const top = recommendations.slice(0, 3)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <Sparkles aria-hidden="true" />
        <h2>Co zrobić teraz?</h2>
      </header>
      {top.length === 0 ? (
        <p className="widget-empty">Brak rekomendacji na teraz.</p>
      ) : (
        <ul className="widget-list">
          {top.map((rec) => (
            <WidgetTaskRow
              key={rec.task.id}
              task={rec.task}
              roomName={rec.room?.name}
              reason={rec.reasons[0] ?? null}
              onComplete={onComplete}
              isPending={isPending}
            />
          ))}
        </ul>
      )}
      <button type="button" className="text-button widget-link" onClick={onMore}>
        Więcej rekomendacji →
      </button>
    </section>
  )
}
```

- [ ] **Step 3: `QuickPointsWidget.tsx`**

```tsx
import { Zap } from 'lucide-react'
import type { Task } from '../../lib/tasks'
import { WidgetTaskRow } from './WidgetTaskRow'

interface Props {
  tasks: Task[]
  isPending: boolean
  onComplete: (task: Task) => void
  onMore: () => void
}

export function QuickPointsWidget({ tasks, isPending, onComplete, onMore }: Props) {
  const quick = tasks.filter((t) => t.task_type === 'quick').slice(0, 3)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <Zap aria-hidden="true" />
        <h2>Szybkie punkty</h2>
      </header>
      {quick.length === 0 ? (
        <p className="widget-empty">Brak szybkich zadań.</p>
      ) : (
        <ul className="widget-list">
          {quick.map((t) => (
            <WidgetTaskRow
              key={t.id}
              task={t}
              roomName={t.expand?.room?.name}
              reason="szybkie"
              onComplete={onComplete}
              isPending={isPending}
            />
          ))}
        </ul>
      )}
      <button type="button" className="text-button widget-link" onClick={onMore}>
        Pokaż szybkie →
      </button>
    </section>
  )
}
```

- [ ] **Step 4: `OverdueWidget.tsx`**

```tsx
import { Clock3 } from 'lucide-react'
import type { Recommendation } from '../../lib/recommendations'
import type { Task } from '../../lib/tasks'
import { WidgetTaskRow } from './WidgetTaskRow'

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
  const top = overdueRecommendations
    .filter((r) => r.status === 'overdue' || r.status === 'very_overdue')
    .slice(0, 3)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <Clock3 aria-hidden="true" />
        <h2>Zaległe</h2>
      </header>
      <p className="widget-count">{overdueCount} zadań wymaga uwagi</p>
      {top.length === 0 ? (
        <p className="widget-empty">Brak zaległości. Wszystko w porządku.</p>
      ) : (
        <ul className="widget-list">
          {top.map((rec) => (
            <WidgetTaskRow
              key={rec.task.id}
              task={rec.task}
              roomName={rec.room?.name}
              reason={rec.reasons[0] ?? 'zaległe'}
              onComplete={onComplete}
              isPending={isPending}
            />
          ))}
        </ul>
      )}
      <button type="button" className="text-button widget-link" onClick={onMore}>
        Pokaż zaległe →
      </button>
    </section>
  )
}
```

- [ ] **Step 5: `WeeklyGoalWidget.tsx`**

```tsx
import { Target } from 'lucide-react'
import { formatPoints, type GoalProgress } from '../../lib/weekScore'

interface Props {
  progress: GoalProgress
  hasGoal: boolean
  onSetGoal: () => void
  onMore: () => void
}

export function WeeklyGoalWidget({ progress, hasGoal, onSetGoal, onMore }: Props) {
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <Target aria-hidden="true" />
        <h2>Cel tygodniowy</h2>
      </header>
      {hasGoal ? (
        <>
          <p className="widget-goal-points">
            {formatPoints(progress.currentPoints)} / {formatPoints(progress.targetPoints)} pkt
          </p>
          <div className="goal-progress">
            <div
              className="goal-progress-bar"
              style={{ width: `${Math.min(100, progress.percent)}%` }}
              aria-hidden="true"
            />
          </div>
          <p className="widget-goal-meta">
            {progress.reached
              ? `Cel osiągnięty (+${formatPoints(progress.surplus)} pkt)`
              : `Brakuje ${formatPoints(progress.remaining)} pkt`}
          </p>
          <button type="button" className="text-button widget-link" onClick={onMore}>
            Szczegóły tygodnia →
          </button>
        </>
      ) : (
        <>
          <p className="widget-empty">Nie ustawiono celu na ten tydzień.</p>
          <button type="button" className="primary-button widget-cta" onClick={onSetGoal}>
            Ustaw cel
          </button>
        </>
      )}
    </section>
  )
}
```

- [ ] **Step 6: `RoomsSummaryWidget.tsx`**

```tsx
import { MapPinned } from 'lucide-react'
import { ROOM_STATUS_LABELS, type RoomStatusInfo } from '../../lib/roomStatus'

interface Props {
  counts: { ok: number; needsAttention: number; neglected: number }
  topRooms: RoomStatusInfo[]
  roomNameById: Record<string, string>
  onMore: () => void
}

export function RoomsSummaryWidget({ counts, topRooms, roomNameById, onMore }: Props) {
  const top = topRooms.filter((r) => r.status !== 'ok').slice(0, 3)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <MapPinned aria-hidden="true" />
        <h2>Pomieszczenia</h2>
      </header>
      <ul className="widget-room-counts">
        <li className="room-count room-count--ok">{counts.ok} OK</li>
        <li className="room-count room-count--attention">
          {counts.needsAttention} Do ogarnięcia
        </li>
        <li className="room-count room-count--neglected">
          {counts.neglected} Zaniedbane
        </li>
      </ul>
      {top.length === 0 ? (
        <p className="widget-empty">Wszystkie pomieszczenia OK.</p>
      ) : (
        <ul className="widget-list">
          {top.map((r) => (
            <li key={r.roomId} className="widget-room-row">
              <span className="widget-task-name">{roomNameById[r.roomId] ?? '—'}</span>
              <span className={`room-pill room-status-${r.status}`}>
                {ROOM_STATUS_LABELS[r.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="text-button widget-link" onClick={onMore}>
        Wszystkie pomieszczenia →
      </button>
    </section>
  )
}
```

- [ ] **Step 7: `RecentActivityWidget.tsx`**

```tsx
import { History } from 'lucide-react'
import { format } from 'date-fns'
import { formatPoints } from '../../lib/weekScore'
import type { TaskLog } from '../../lib/taskLogs'

interface Props {
  logs: TaskLog[]
  onMore: () => void
}

export function RecentActivityWidget({ logs, onMore }: Props) {
  const recent = logs.slice(0, 5)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <History aria-hidden="true" />
        <h2>Ostatnia aktywność</h2>
      </header>
      {recent.length === 0 ? (
        <p className="widget-empty">Brak wykonań. Odhacz pierwsze zadanie.</p>
      ) : (
        <ul className="widget-list">
          {recent.map((log) => {
            const day = log.completed_at?.slice(0, 10) ?? ''
            const pretty = day ? format(new Date(day), 'dd.MM') : ''
            return (
              <li key={log.id} className="widget-activity-row">
                <span className="widget-task-name">{log.task_name_snapshot}</span>
                <ul className="task-meta">
                  <li>{formatPoints(log.points_snapshot)} pkt</li>
                  <li aria-hidden="true">·</li>
                  <li>{pretty}</li>
                </ul>
              </li>
            )
          })}
        </ul>
      )}
      <button type="button" className="text-button widget-link" onClick={onMore}>
        Pełna historia →
      </button>
    </section>
  )
}
```

- [ ] **Step 8: `DashboardGrid.tsx`**

```tsx
import type { ReactNode } from 'react'

interface Props {
  children: ReactNode
}

export function DashboardGrid({ children }: Props) {
  return <div className="dashboard-grid">{children}</div>
}
```

- [ ] **Step 9: Add CSS classes to `frontend/src/index.css`** (append near the `.dashboard-view` block ~line 1516). Token-compliant, no new colors/radius:

```css
.dashboard-grid {
  display: grid;
  gap: var(--space-md, 16px);
  grid-template-columns: 1fr;
  margin-top: var(--space-md, 16px);
}
@media (min-width: 768px) {
  .dashboard-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (min-width: 1024px) {
  .dashboard-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.dashboard-widget {
  background: var(--color-canvas, #fffaf0);
  border: 1px solid var(--color-hairline, #e5e5e5);
  border-radius: var(--radius-lg, 16px);
  padding: var(--space-md, 16px);
  display: flex;
  flex-direction: column;
  gap: var(--space-xs, 8px);
}
.widget-head {
  display: flex;
  align-items: center;
  gap: var(--space-xs, 8px);
}
.widget-head h2 {
  font-size: 1rem;
  font-weight: 600;
}
.widget-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-xs, 8px);
}
.widget-task-row,
.widget-room-row,
.widget-activity-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs, 8px);
  padding: var(--space-xs, 8px) 0;
  border-bottom: 1px solid var(--color-hairline-soft, #f0f0f0);
}
.widget-task-row:last-child,
.widget-room-row:last-child,
.widget-activity-row:last-child {
  border-bottom: none;
}
.widget-task-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.widget-task-name {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.widget-done {
  flex: 0 0 auto;
  padding: 8px 10px;
  min-height: 36px;
}
.widget-link {
  align-self: flex-start;
  margin-top: var(--space-xxs, 4px);
}
.widget-empty {
  color: var(--color-muted, #6a6a6a);
  font-size: 0.875rem;
}
.widget-count,
.widget-goal-meta,
.widget-goal-points {
  font-size: 0.875rem;
  color: var(--color-body, #3a3a3a);
}
.widget-goal-points {
  font-weight: 600;
  font-size: 1rem;
}
.widget-cta {
  align-self: flex-start;
  margin-top: var(--space-xxs, 4px);
}
.widget-room-counts {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xxs, 4px);
}
.room-count {
  font-size: 0.8125rem;
  font-weight: 600;
  padding: 4px 8px;
  border-radius: var(--radius-pill, 9999px);
  background: var(--color-surface-card, #f5f0e0);
}
.room-count--ok { color: var(--color-success, #22c55e); }
.room-count--attention { color: var(--color-warning, #f59e0b); }
.room-count--neglected { color: var(--color-error, #ef4444); }
.room-status-ok .room-pill,
.room-pill.room-status-ok { /* uses existing room-pill palette */ }
```

If `--color-canvas` etc. are not defined as CSS vars in `index.css`, use the literal hex from `DESIGN-clay.md` (e.g. `#fffaf0`). Check `:root` in `index.css` first; match whatever convention the file already uses (fallback shown above).

- [ ] **Step 10: Verify**

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 11: Commit**

```bash
git add frontend/src/components/dashboard frontend/src/index.css
git commit -m "feat(stage10): widgety dashboardu (rekomendacje, szybkie, zalegle, cel, pomieszczenia, aktywnosc)"
```

---

## Task 5: Expandable room card on dashboard

**Files:**
- Create: `frontend/src/components/dashboard/RoomExpandableCard.tsx`

**Interfaces:**
- Consumes: `RoomStatusInfo` (`roomStatus.ts`), `Recommendation`/`Task`, `useCompleteTask` (Task 2), `formatPoints`, `ROOM_STATUS_LABELS`, `describeRoomActivity`.
- Produces: a collapsible card; collapsed shows name/status/counts/top task/chevron; expanded shows `Najlepsze teraz` / `Szybkie` / `Zaległe` (max 3 each) with `Zrobione`, plus `Pokaż wszystko` link to `/pomieszczenia/:id`.

- [ ] **Step 1: Write the component**

```tsx
import { useState } from 'react'
import { ChevronDown, Check } from 'lucide-react'
import { formatPoints } from '../../lib/weekScore'
import { ROOM_STATUS_LABELS, describeRoomActivity, type RoomStatusInfo } from '../../lib/roomStatus'
import type { Recommendation } from '../../lib/recommendations'
import type { Task } from '../../lib/tasks'

interface RoomExpandableCardProps {
  statusInfo: RoomStatusInfo
  roomName: string
  bestNow: Recommendation[]
  quick: Task[]
  overdue: Recommendation[]
  pendingId: string | null
  onComplete: (task: Task) => void
  onOpenRoom: (roomId: string) => void
}

export function RoomExpandableCard({
  statusInfo,
  roomName,
  bestNow,
  quick,
  overdue,
  pendingId,
  onComplete,
  onOpenRoom,
}: RoomExpandableCardProps) {
  const [open, setOpen] = useState(false)
  const topTask = bestNow[0]?.task ?? null
  const counts = [
    statusInfo.overdue + statusInfo.veryOverdue > 0
      ? `${statusInfo.overdue + statusInfo.veryOverdue} zaległe`
      : null,
    statusInfo.quick > 0 ? `${statusInfo.quick} szybkie` : null,
    `${statusInfo.activeTasks} aktywnych`,
  ].filter(Boolean)

  return (
    <article className={`room-card room-status-${statusInfo.status}`}>
      <button
        type="button"
        className="room-card-head"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <div className="room-card-title">
          <span className="room-card-name">{roomName}</span>
          <span className={`room-pill room-status-${statusInfo.status}`}>
            {ROOM_STATUS_LABELS[statusInfo.status]}
          </span>
        </div>
        <ul className="room-card-meta">
          {counts.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
          <li aria-hidden="true">·</li>
          <li>{describeRoomActivity(statusInfo.daysSinceActivity)}</li>
        </ul>
        {topTask ? (
          <p className="room-card-top">
            Najlepsze teraz: {topTask.name} · {formatPoints(topTask.points)} pkt
          </p>
        ) : null}
        <ChevronDown
          aria-hidden="true"
          className={`room-card-chevron ${open ? 'is-open' : ''}`}
        />
      </button>

      {open ? (
        <div className="room-card-body">
          <RoomSlice
            title="Najlepsze teraz"
            items={bestNow.map((r) => ({
              id: r.task.id,
              task: r.task,
              meta: r.reasons[0] ?? null,
            }))}
            pendingId={pendingId}
            onComplete={onComplete}
          />
          <RoomSlice
            title="Szybkie"
            items={quick.slice(0, 3).map((t) => ({ id: t.id, task: t, meta: 'szybkie' }))}
            pendingId={pendingId}
            onComplete={onComplete}
          />
          <RoomSlice
            title="Zaległe"
            items={overdue.slice(0, 3).map((r) => ({
              id: r.task.id,
              task: r.task,
              meta: r.reasons[0] ?? 'zaległe',
            }))}
            pendingId={pendingId}
            onComplete={onComplete}
          />
          <button
            type="button"
            className="text-button widget-link"
            onClick={() => onOpenRoom(statusInfo.roomId)}
          >
            Pokaż wszystko →
          </button>
        </div>
      ) : null}
    </article>
  )
}

interface RoomSliceItem {
  id: string
  task: Task
  meta: string | null
}
function RoomSlice({
  title,
  items,
  pendingId,
  onComplete,
}: {
  title: string
  items: RoomSliceItem[]
  pendingId: string | null
  onComplete: (task: Task) => void
}) {
  if (items.length === 0) return null
  return (
    <div className="room-slice">
      <p className="room-slice-title">{title}</p>
      <ul className="widget-list">
        {items.map((it) => (
          <li key={it.id} className="widget-task-row">
            <div className="widget-task-main">
              <span className="widget-task-name">{it.task.name}</span>
              <ul className="task-meta">
                {it.meta ? <li>{it.meta}</li> : null}
                <li aria-hidden="true">·</li>
                <li>{formatPoints(it.task.points)} pkt</li>
              </ul>
            </div>
            <button
              type="button"
              className="primary-button today-done widget-done"
              onClick={() => onComplete(it.task)}
              disabled={pendingId === it.task.id}
              aria-label={`Zrobione: ${it.task.name}`}
            >
              <Check size={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
```

- [ ] **Step 2: Add CSS** (append to `index.css`):

```css
.room-card {
  background: var(--color-canvas, #fffaf0);
  border: 1px solid var(--color-hairline, #e5e5e5);
  border-radius: var(--radius-lg, 16px);
  overflow: hidden;
}
.room-card-head {
  width: 100%;
  background: transparent;
  border: none;
  text-align: left;
  padding: var(--space-md, 16px);
  display: flex;
  flex-direction: column;
  gap: var(--space-xxs, 4px);
  cursor: pointer;
}
.room-card-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-xs, 8px);
}
.room-card-name { font-weight: 600; }
.room-card-meta {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-xxs, 4px);
  font-size: 0.8125rem;
  color: var(--color-muted, #6a6a6a);
  padding: 0;
  margin: 0;
}
.room-card-top {
  font-size: 0.8125rem;
  color: var(--color-body, #3a3a3a);
}
.room-card-chevron { transition: transform 0.15s ease; align-self: flex-end; }
.room-card-chevron.is-open { transform: rotate(180deg); }
.room-card-body {
  padding: 0 var(--space-md, 16px) var(--space-md, 16px);
  display: flex;
  flex-direction: column;
  gap: var(--space-sm, 12px);
  border-top: 1px solid var(--color-hairline-soft, #f0f0f0);
}
.room-slice-title {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--color-muted, #6a6a6a);
  margin: var(--space-xs, 8px) 0 0;
}
.room-pill.room-status-ok { background: rgba(34,197,94,0.15); color: #15803d; }
.room-pill.room-status-needs_attention { background: rgba(245,158,11,0.15); color: #b45309; }
.room-pill.room-status-neglected { background: rgba(239,68,68,0.15); color: #b91c1c; }
```

- [ ] **Step 3: Verify**

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/dashboard/RoomExpandableCard.tsx frontend/src/index.css
git commit -m "feat(stage10): rozwijana karta pomieszczenia z odhaczaniem na dashboardzie"
```

---

## Task 6: Rewrite `DashboardView.tsx` as widget dashboard + search + expandable rooms

**Files:**
- Modify: `frontend/src/views/DashboardView.tsx`

**Interfaces:**
- Consumes: all widget components (Task 4), `RoomExpandableCard` (Task 5), `useCompleteTask` (Task 2), `useTasks`, `useTaskLogs`, `useHouseholdMembers`, `useWeeklyGoal`, `buildTaskStatusMap`, `getRecommendedTasks`, `buildRoomBacklog`, `getRoomStatusSummary`, `countRoomStatuses`, `TaskSearchBox` (Task 9), `filterLogsThisWeek`, `sumPoints`, `goalProgress`.

- [ ] **Step 1: Replace the whole file**

```tsx
import { useMemo } from 'react'
import { getWeekDateRange, filterLogsThisWeek, sumPoints, goalProgress } from '../lib/weekScore'
import { useTasks } from '../lib/tasks'
import { useTaskLogs, useHouseholdMembers } from '../lib/taskLogs'
import { useWeeklyGoal } from '../lib/weeklyGoals'
import { useCompleteTask } from '../lib/useCompleteTask'
import { buildTaskStatusMap } from '../lib/taskStatus'
import {
  getRecommendedTasks,
  buildRoomBacklog,
  type RecommendationMode,
} from '../lib/recommendations'
import {
  getRoomStatusSummary,
  countRoomStatuses,
} from '../lib/roomStatus'
import { DashboardGrid } from '../components/dashboard/DashboardGrid'
import { RecommendationsWidget } from '../components/dashboard/RecommendationsWidget'
import { QuickPointsWidget } from '../components/dashboard/QuickPointsWidget'
import { OverdueWidget } from '../components/dashboard/OverdueWidget'
import { WeeklyGoalWidget } from '../components/dashboard/WeeklyGoalWidget'
import { RoomsSummaryWidget } from '../components/dashboard/RoomsSummaryWidget'
import { RecentActivityWidget } from '../components/dashboard/RecentActivityWidget'
import { RoomExpandableCard } from '../components/dashboard/RoomExpandableCard'
import { TaskSearchBox } from '../components/TaskSearchBox'

interface DashboardViewProps {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

export function DashboardView({ householdId, userId, onNavigate }: DashboardViewProps) {
  const weekRange = useMemo(() => getWeekDateRange(), [])
  const tasksQuery = useTasks(householdId)
  const logsQuery = useTaskLogs(householdId, {})
  const membersQuery = useHouseholdMembers(householdId)
  const goalQuery = useWeeklyGoal(householdId, weekRange.dateFrom)
  const complete = useCompleteTask(householdId, userId)

  const tasks = tasksQuery.data ?? []
  const logs = logsQuery.data ?? []
  const goal = goalQuery.data

  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logs), [tasks, logs])
  const roomBacklog = useMemo(() => buildRoomBacklog(tasks, statusMap), [tasks, statusMap])
  const logsThisWeek = useMemo(() => filterLogsThisWeek(logs), [logs])
  const currentPoints = useMemo(() => sumPoints(logsThisWeek), [logsThisWeek])
  const progress = useMemo(
    () => goalProgress(currentPoints, goal?.target_points ?? 0),
    [currentPoints, goal?.target_points],
  )

  const rooms = useMemo(() => {
    const seen = new Map<string, NonNullable<Task['expand']>['room']>()
    for (const t of tasks) {
      const r = t.expand?.room
      if (r && !seen.has(r.id)) seen.set(r.id, r)
    }
    return Array.from(seen.values())
  }, [tasks])

  const roomStatuses = useMemo(
    () => getRoomStatusSummary(rooms, tasks, statusMap, logs),
    [rooms, tasks, statusMap, logs],
  )
  const roomCounts = useMemo(() => countRoomStatuses(roomStatuses), [roomStatuses])
  const roomNameById = useMemo(() => {
    const m: Record<string, string> = {}
    for (const r of rooms) m[r.id] = r.name
    return m
  }, [rooms])

  const todayDoneIds = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    const ids = new Set<string>()
    for (const l of logs) if (l.completed_at?.startsWith(today)) ids.add(l.task)
    return ids
  }, [logs])

  const recContext = useMemo(
    () => ({
      weekStart: weekRange.dateFrom,
      goalTarget: goal?.target_points ?? 0,
      currentPoints,
      roomBacklog,
      doneTodayTaskIds: todayDoneIds,
    }),
    [weekRange.dateFrom, goal?.target_points, currentPoints, roomBacklog, todayDoneIds],
  )

  const recommendations = useMemo(
    () => getRecommendedTasks(tasks, statusMap, logs, recContext, 'fifteen_minutes' as RecommendationMode, 50),
    [tasks, statusMap, logs, recContext],
  )
  const topRecs = recommendations.slice(0, 3)
  const overdueCount = useMemo(
    () =>
      tasks.filter((t) => {
        const s = statusMap.get(t.id)?.status
        return s === 'overdue' || s === 'very_overdue' || s === 'no_history'
      }).length,
    [tasks, statusMap],
  )

  const isLoading = tasksQuery.isLoading || logsQuery.isLoading
  const isError = tasksQuery.isError || logsQuery.isError

  if (isLoading) return <div className="catalog-status">Wczytywanie…</div>
  if (isError) return <div className="catalog-status">Nie udało się wczytać danych.</div>

  return (
    <div className="dashboard-view">
      {complete.successMsg ? (
        <div className="success-toast" role="status">{complete.successMsg}</div>
      ) : null}
      {complete.errorMsg ? (
        <div className="form-error" role="alert">{complete.errorMsg}</div>
      ) : null}

      <header className="dashboard-header">
        <h1>Start</h1>
        <p className="dashboard-intro">Szybki przegląd domu i zadań.</p>
      </header>

      <TaskSearchBox
        householdId={householdId}
        userId={userId}
        tasks={tasks}
        rooms={rooms}
        categories={tasks
          .map((t) => t.expand?.category)
          .filter((c, i, arr): c is NonNullable<typeof c> =>
            Boolean(c) && arr.findIndex((x) => x?.id === c!.id) === i,
          )}
        pendingId={complete.pendingId}
        onComplete={complete.complete}
        onNavigate={onNavigate}
      />

      <DashboardGrid>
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
        <WeeklyGoalWidget
          progress={progress}
          hasGoal={Boolean(goal)}
          onSetGoal={() => onNavigate('/tydzien')}
          onMore={() => onNavigate('/tydzien')}
        />
        <RoomsSummaryWidget
          counts={roomCounts}
          topRooms={roomStatuses}
          roomNameById={roomNameById}
          onMore={() => onNavigate('/pomieszczenia')}
        />
        <RecentActivityWidget logs={logs} onMore={() => onNavigate('/historia')} />
      </DashboardGrid>

      <section className="dashboard-rooms" aria-label="Pomieszczenia">
        <h2 className="section-label">Pomieszczenia</h2>
        <div className="rooms-expandable-list">
          {roomStatuses.length === 0 ? (
            <p className="widget-empty">Brak pomieszczeń.</p>
          ) : (
            roomStatuses.map((rs) => {
              const roomTasks = tasks.filter(
                (t) => t.is_active !== false && !t.archived_at && t.room === rs.roomId,
              )
              return (
                <RoomExpandableCard
                  key={rs.roomId}
                  statusInfo={rs}
                  roomName={roomNameById[rs.roomId] ?? '—'}
                  bestNow={recommendations.filter((r) => r.room?.id === rs.roomId).slice(0, 3)}
                  quick={roomTasks.filter((t) => t.task_type === 'quick')}
                  overdue={recommendations
                    .filter(
                      (r) =>
                        r.room?.id === rs.roomId &&
                        (r.status === 'overdue' || r.status === 'very_overdue'),
                    )
                    .slice(0, 3)}
                  pendingId={complete.pendingId}
                  onComplete={complete.complete}
                  onOpenRoom={(id) => onNavigate(`/pomieszczenia/${id}`)}
                />
              )
            })
          )}
        </div>
      </section>

      <div style={{ height: 'var(--space-xxl, 48px)' }} aria-hidden="true" />
    </div>
  )
}

// Local type alias to avoid importing Task type noise into the rooms memo.
import type { Task } from '../lib/tasks'
```

> Note: move the `import type { Task }` to the top of the file with the other imports in the final version; the trailing import is shown separately only to keep the diff readable. Consolidate imports.

- [ ] **Step 2: Add minimal CSS** for `.dashboard-header` and `.rooms-expandable-list`:

```css
.dashboard-header h1 { margin: 0; }
.dashboard-rooms { margin-top: var(--space-lg, 24px); }
.rooms-expandable-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm, 12px);
  margin-top: var(--space-xs, 8px);
}
```

- [ ] **Step 3: Verify** (will fail until Task 9 `TaskSearchBox` exists — if executing in order, Task 9 lands before this step's verification, or temporarily comment the `<TaskSearchBox>` usage and re-add in Task 9).

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 4: Commit** (after Task 9 makes it build, or commit the widget/rooms part now and the search wiring with Task 9)

```bash
git add frontend/src/views/DashboardView.tsx frontend/src/index.css
git commit -m "feat(stage10): przebuduj Start na dashboard widgetów z rozwijanymi pomieszczeniami"
```

---

## Task 7: `RoomsView.tsx` (full `/pomieszczenia` list)

**Files:**
- Create: `frontend/src/views/RoomsView.tsx`

**Interfaces:**
- Consumes: `useTasks`, `useTaskLogs`, `useCompleteTask`, `buildTaskStatusMap`, `getRoomStatusSummary`, `getRecommendedTasks`, `buildRoomBacklog`, `formatPoints`, `ROOM_STATUS_LABELS`, `describeRoomActivity`, `TaskSearchBox`.
- Produces: full rooms list with status, counts (active/overdue/quick/big), last activity, top task, click → `/pomieszczenia/:id`.

- [ ] **Step 1: Write the view**

```tsx
import { useMemo } from 'react'
import { DoorOpen } from 'lucide-react'
import { useTasks } from '../lib/tasks'
import { useTaskLogs } from '../lib/taskLogs'
import { useCompleteTask } from '../lib/useCompleteTask'
import { buildTaskStatusMap } from '../lib/taskStatus'
import {
  getRecommendedTasks,
  buildRoomBacklog,
  type RecommendationMode,
} from '../lib/recommendations'
import {
  getRoomStatusSummary,
  describeRoomActivity,
  ROOM_STATUS_LABELS,
} from '../lib/roomStatus'
import { formatPoints, getWeekDateRange, filterLogsThisWeek, sumPoints } from '../lib/weekScore'
import { TaskSearchBox } from '../components/TaskSearchBox'

interface RoomsViewProps {
  householdId: string
  userId: string
  isDesktop: boolean
  onNavigate: (path: string) => void
}

export function RoomsView({ householdId, userId, isDesktop: _isDesktop, onNavigate }: RoomsViewProps) {
  const tasksQuery = useTasks(householdId)
  const logsQuery = useTaskLogs(householdId, {})
  const complete = useCompleteTask(householdId, userId)

  const tasks = tasksQuery.data ?? []
  const logs = logsQuery.data ?? []
  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logs), [tasks, logs])
  const roomBacklog = useMemo(() => buildRoomBacklog(tasks, statusMap), [tasks, statusMap])
  const rooms = useMemo(() => {
    const seen = new Map<string, NonNullable<(typeof tasks)[number]['expand']>['room']>()
    for (const t of tasks) {
      const r = t.expand?.room
      if (r && !seen.has(r.id)) seen.set(r.id, r)
    }
    return Array.from(seen.values())
  }, [tasks])

  const summaries = useMemo(
    () => getRoomStatusSummary(rooms, tasks, statusMap, logs),
    [rooms, tasks, statusMap, logs],
  )

  const weekRange = useMemo(() => getWeekDateRange(), [])
  const currentPoints = useMemo(
    () => sumPoints(filterLogsThisWeek(logs)),
    [logs],
  )
  const recommendations = useMemo(
    () =>
      getRecommendedTasks(
        tasks,
        statusMap,
        logs,
        {
          weekStart: weekRange.dateFrom,
          goalTarget: 0,
          currentPoints,
          roomBacklog,
          doneTodayTaskIds: new Set(),
        },
        'fifteen_minutes' as RecommendationMode,
        100,
      ),
    [tasks, statusMap, logs, weekRange.dateFrom, currentPoints, roomBacklog],
  )

  if (tasksQuery.isLoading || logsQuery.isLoading) {
    return <p className="catalog-status">Ładowanie pomieszczeń…</p>
  }
  if (tasksQuery.isError || logsQuery.isError) {
    return <p className="form-error">Nie udało się pobrać danych.</p>
  }

  return (
    <div className="rooms-view">
      {complete.successMsg ? <div className="success-toast" role="status">{complete.successMsg}</div> : null}
      {complete.errorMsg ? <div className="form-error" role="alert">{complete.errorMsg}</div> : null}

      <TaskSearchBox
        householdId={householdId}
        userId={userId}
        tasks={tasks}
        rooms={rooms}
        categories={tasks
          .map((t) => t.expand?.category)
          .filter((c, i, arr): c is NonNullable<typeof c> =>
            Boolean(c) && arr.findIndex((x) => x?.id === c!.id) === i,
          )}
        pendingId={complete.pendingId}
        onComplete={complete.complete}
        onNavigate={onNavigate}
      />

      {summaries.length === 0 ? (
        <article className="info-card">
          <DoorOpen aria-hidden="true" />
          <h3>Brak pomieszczeń</h3>
          <p>Dodaj pomieszczenia w Ustawienia → Pomieszczenia.</p>
          <button className="text-button" type="button" onClick={() => onNavigate('/ustawienia/pomieszczenia')}>
            Zarządzaj pomieszczeniami →
          </button>
        </article>
      ) : (
        <ul className="rooms-list" aria-label="Pomieszczenia">
          {summaries.map((s) => {
            const roomName = rooms.find((r) => r.id === s.roomId)?.name ?? '—'
            const topRec = recommendations.find((r) => r.room?.id === s.roomId)
            return (
              <li key={s.roomId} className="rooms-list-item">
                <button
                  type="button"
                  className="rooms-list-button"
                  onClick={() => onNavigate(`/pomieszczenia/${s.roomId}`)}
                >
                  <div className="rooms-list-head">
                    <span className="rooms-list-name">{roomName}</span>
                    <span className={`room-pill room-status-${s.status}`}>
                      {ROOM_STATUS_LABELS[s.status]}
                    </span>
                  </div>
                  <ul className="task-meta">
                    <li>{s.activeTasks} aktywnych</li>
                    <li aria-hidden="true">·</li>
                    <li>{s.overdue + s.veryOverdue} zaległych</li>
                    <li aria-hidden="true">·</li>
                    <li>{s.quick} szybkich</li>
                    <li aria-hidden="true">·</li>
                    <li>{s.big} dużych</li>
                    <li aria-hidden="true">·</li>
                    <li>{describeRoomActivity(s.daysSinceActivity)}</li>
                  </ul>
                  {topRec ? (
                    <p className="rooms-list-top">
                      Najlepsze teraz: {topRec.task.name} · {formatPoints(topRec.task.points)} pkt
                    </p>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Add CSS**

```css
.rooms-list { list-style: none; padding: 0; margin: var(--space-md, 16px) 0 0; display: flex; flex-direction: column; gap: var(--space-sm, 12px); }
.rooms-list-button {
  width: 100%; text-align: left; background: var(--color-canvas, #fffaf0);
  border: 1px solid var(--color-hairline, #e5e5e5); border-radius: var(--radius-lg, 16px);
  padding: var(--space-md, 16px); cursor: pointer;
}
.rooms-list-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-xs, 8px); }
.rooms-list-name { font-weight: 600; }
.rooms-list-top { font-size: 0.8125rem; color: var(--color-body, #3a3a3a); margin-top: var(--space-xxs, 4px); }
```

- [ ] **Step 3: Verify** (builds once Task 9 `TaskSearchBox` exists)

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/views/RoomsView.tsx frontend/src/index.css
git commit -m "feat(stage10): pełny widok Pomieszczenia ze statusem i licznikami"
```

---

## Task 8: `RoomDetailView.tsx` (`/pomieszczenia/:id`)

**Files:**
- Create: `frontend/src/views/RoomDetailView.tsx`

**Interfaces:**
- Consumes: same hooks + `getRoomStatus` (single room), `formatPoints`, `ROOM_STATUS_LABELS`, `describeRoomActivity`, `taskTypeLabels`, `describeLastDone`, `TASK_STATUS_LABELS`. Receives `roomId` prop from App routing.

- [ ] **Step 1: Write the view**

```tsx
import { useMemo } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { useTasks, taskTypeLabels } from '../lib/tasks'
import { useTaskLogs } from '../lib/taskLogs'
import { useCompleteTask } from '../lib/useCompleteTask'
import {
  buildTaskStatusMap,
  describeLastDone,
  TASK_STATUS_LABELS,
} from '../lib/taskStatus'
import { getRoomStatus, ROOM_STATUS_LABELS, describeRoomActivity } from '../lib/roomStatus'
import { formatPoints } from '../lib/weekScore'
import type { Task } from '../lib/tasks'

interface RoomDetailViewProps {
  householdId: string
  userId: string
  roomId: string
  isDesktop: boolean
  onNavigate: (path: string) => void
}

export function RoomDetailView({
  householdId,
  userId,
  roomId,
  isDesktop: _isDesktop,
  onNavigate,
}: RoomDetailViewProps) {
  const tasksQuery = useTasks(householdId)
  const logsQuery = useTaskLogs(householdId, {})
  const complete = useCompleteTask(householdId, userId)

  const tasks = tasksQuery.data ?? []
  const logs = logsQuery.data ?? []
  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logs), [tasks, logs])
  const status = useMemo(
    () => getRoomStatus(roomId, tasks, statusMap, logs),
    [roomId, tasks, statusMap, logs],
  )
  const room = useMemo(() => tasks.find((t) => t.room === roomId)?.expand?.room ?? null, [tasks, roomId])
  const roomTasks = useMemo(
    () => tasks.filter((t) => t.room === roomId && t.is_active !== false && !t.archived_at),
    [tasks, roomId],
  )
  const roomLogs = useMemo(
    () => logs.filter((l) => l.expand?.task?.room === roomId).slice(0, 10),
    [logs, roomId],
  )

  if (tasksQuery.isLoading || logsQuery.isLoading) return <p className="catalog-status">Ładowanie…</p>
  if (!room) {
    return (
      <article className="info-card">
        <h3>Nie znaleziono pomieszczenia</h3>
        <button className="text-button" type="button" onClick={() => onNavigate('/pomieszczenia')}>
          ← Wróć do pomieszczeń
        </button>
      </article>
    )
  }

  const groups: Array<{ title: string; items: Task[] }> = [
    { title: 'Szybkie', items: roomTasks.filter((t) => t.task_type === 'quick') },
    { title: 'Zaległe', items: roomTasks.filter((t) => {
        const s = statusMap.get(t.id)?.status
        return s === 'overdue' || s === 'very_overdue'
      }) },
    { title: 'Większe zadania', items: roomTasks.filter((t) => t.task_type === 'big') },
    { title: 'Wszystkie aktywne', items: roomTasks },
  ]

  return (
    <div className="room-detail-view">
      {complete.successMsg ? <div className="success-toast" role="status">{complete.successMsg}</div> : null}
      {complete.errorMsg ? <div className="form-error" role="alert">{complete.errorMsg}</div> : null}

      <button
        type="button"
        className="text-button"
        onClick={() => onNavigate('/pomieszczenia')}
      >
        <ArrowLeft size={16} aria-hidden="true" /> Pomieszczenia
      </button>

      <header className="room-detail-head">
        <h1>{room.name}</h1>
        <span className={`room-pill room-status-${status.status}`}>
          {ROOM_STATUS_LABELS[status.status]}
        </span>
      </header>
      <ul className="task-meta">
        <li>{formatPoints(status.activePoints)} pkt do zdobycia</li>
        <li aria-hidden="true">·</li>
        <li>{status.overdue + status.veryOverdue} zaległych</li>
        <li aria-hidden="true">·</li>
        <li>{describeRoomActivity(status.daysSinceActivity)}</li>
      </ul>

      {groups.map((g) =>
        g.items.length === 0 ? null : (
          <section key={g.title} className="room-detail-group" aria-label={g.title}>
            <h2 className="section-label">{g.title}</h2>
            <ul className="task-list">
              {g.items.map((task) => {
                const info = statusMap.get(task.id)
                return (
                  <li key={task.id} className="task-item today-item">
                    <div className="task-main">
                      <div className="task-headline">
                        <h3>{task.name}</h3>
                        <span className="points-pill">{formatPoints(task.points)} pkt</span>
                        {info ? (
                          <span className={`status-pill status-${info.status}`}>
                            {TASK_STATUS_LABELS[info.status]}
                          </span>
                        ) : null}
                      </div>
                      <ul className="task-meta">
                        <li>{taskTypeLabels[task.task_type]}</li>
                        {info ? <li aria-hidden="true">·</li> : null}
                        {info ? <li>{describeLastDone(info)}</li> : null}
                      </ul>
                    </div>
                    <div className="task-actions">
                      <button
                        type="button"
                        className="primary-button today-done"
                        onClick={() => complete.complete(task)}
                        disabled={complete.pendingId === task.id}
                        aria-label={`Zrobione: ${task.name}`}
                      >
                        <Check aria-hidden="true" />
                        <span>{complete.pendingId === task.id ? 'Zapisywanie…' : 'Zrobione'}</span>
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ),
      )}

      <section className="room-detail-group" aria-label="Ostatnie wykonania">
        <h2 className="section-label">Ostatnie wykonania</h2>
        {roomLogs.length === 0 ? (
          <p className="widget-empty">Brak wykonań w tym pomieszczeniu.</p>
        ) : (
          <ul className="history-list">
            {roomLogs.map((log) => (
              <li key={log.id} className="history-entry">
                <div className="history-entry-main">
                  <div className="history-entry-headline">
                    <h3>{log.task_name_snapshot}</h3>
                    <span className="points-pill">{formatPoints(log.points_snapshot)} pkt</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
```

- [ ] **Step 2: Add CSS**

```css
.room-detail-head { display: flex; align-items: center; gap: var(--space-sm, 12px); margin-top: var(--space-xs, 8px); }
.room-detail-head h1 { margin: 0; }
.room-detail-group { margin-top: var(--space-lg, 24px); }
```

- [ ] **Step 3: Verify** (after Task 9 + route wiring in Task 10)

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/views/RoomDetailView.tsx frontend/src/index.css
git commit -m "feat(stage10): szczegół pomieszczenia /pomieszczenia/:id z odhaczaniem"
```

---

## Task 9: `TaskSearchBox.tsx` component

**Files:**
- Create: `frontend/src/components/TaskSearchBox.tsx`

**Interfaces:**
- Consumes: `Task`, `Room`, `TaskCategory`, `useCompleteTask`, `filterTasks`/`isSearchActive`/`EMPTY_SEARCH_FILTERS` (`taskSearch.ts`), `taskTypeLabels`, `describeLastDone`, `TASK_STATUS_LABELS`, `buildTaskStatusMap` (or receive statusMap). To keep it self-contained, receives `tasks`, `rooms`, `categories`, `onComplete`, `pendingId` props and builds its own status map from logs via a prop.

- [ ] **Step 1: Write the component**

```tsx
import { useMemo, useState } from 'react'
import { Search, Check, X } from 'lucide-react'
import type { Task, Room, TaskCategory, TaskType } from '../lib/tasks'
import { taskTypeLabels } from '../lib/tasks'
import { filterTasks, isSearchActive, EMPTY_SEARCH_FILTERS, type TaskSearchFilters } from '../lib/taskSearch'
import { buildTaskStatusMap, describeLastDone, TASK_STATUS_LABELS } from '../lib/taskStatus'
import type { TaskLog } from '../lib/taskLogs'
import { formatPoints } from '../lib/weekScore'

interface TaskSearchBoxProps {
  householdId: string
  userId: string
  tasks: Task[]
  rooms: Room[]
  categories: TaskCategory[]
  logs: TaskLog[]
  pendingId: string | null
  onComplete: (task: Task) => void
  onNavigate: (path: string) => void
}

export function TaskSearchBox({
  tasks,
  rooms,
  categories,
  logs,
  pendingId,
  onComplete,
}: TaskSearchBoxProps) {
  const [filters, setFilters] = useState<TaskSearchFilters>(EMPTY_SEARCH_FILTERS)
  const active = isSearchActive(filters)
  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logs), [tasks, logs])
  const results = useMemo(() => filterTasks(tasks, filters), [tasks, filters])

  const popular = useMemo(() => {
    if (active) return []
    // ponytail: cheap "popular" = quick active tasks by urgency, max 5. No extra query.
    return tasks
      .filter((t) => t.is_active !== false && !t.archived_at && t.task_type === 'quick')
      .slice(0, 5)
  }, [tasks, active])

  const shown = active ? results : popular

  return (
    <section className="task-search" aria-label="Wyszukiwarka zadań">
      <div className="task-search-input">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          inputMode="search"
          placeholder="Szukaj zadania po nazwie…"
          value={filters.query}
          onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
          aria-label="Szukaj zadania"
        />
        {filters.query ? (
          <button
            type="button"
            className="icon-button"
            aria-label="Wyczyść"
            onClick={() => setFilters((f) => ({ ...f, query: '' }))}
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="task-search-filters">
        <label>
          Pomieszczenie
          <select
            value={filters.roomId}
            onChange={(e) => setFilters((f) => ({ ...f, roomId: e.target.value }))}
          >
            <option value="all">Wszystkie</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        <label>
          Kategoria
          <select
            value={filters.categoryId}
            onChange={(e) => setFilters((f) => ({ ...f, categoryId: e.target.value }))}
          >
            <option value="all">Wszystkie</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label>
          Rozmiar
          <select
            value={filters.taskType}
            onChange={(e) => setFilters((f) => ({ ...f, taskType: e.target.value as TaskType | 'all' }))}
          >
            <option value="all">Wszystkie</option>
            {(Object.keys(taskTypeLabels) as TaskType[]).map((tt) => (
              <option key={tt} value={tt}>{taskTypeLabels[tt]}</option>
            ))}
          </select>
        </label>
      </div>

      {shown.length > 0 ? (
        <ul className="task-list task-search-results" aria-label="Wyniki wyszukiwania">
          {shown.map((task) => {
            const info = statusMap.get(task.id)
            return (
              <li key={task.id} className="task-item today-item">
                <div className="task-main">
                  <div className="task-headline">
                    <h3>{task.name}</h3>
                    <span className="points-pill">{formatPoints(task.points)} pkt</span>
                    {info ? (
                      <span className={`status-pill status-${info.status}`}>
                        {TASK_STATUS_LABELS[info.status]}
                      </span>
                    ) : null}
                  </div>
                  <ul className="task-meta">
                    {task.expand?.room ? <li>{task.expand.room.name}</li> : null}
                    {task.expand?.category ? <li>{task.expand.category.name}</li> : null}
                    <li>{taskTypeLabels[task.task_type]}</li>
                    {info ? <li>· {describeLastDone(info)}</li> : null}
                  </ul>
                </div>
                <div className="task-actions">
                  <button
                    type="button"
                    className="primary-button today-done"
                    onClick={() => onComplete(task)}
                    disabled={pendingId === task.id}
                    aria-label={`Zrobione: ${task.name}`}
                  >
                    <Check aria-hidden="true" />
                    <span>Zrobione</span>
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      ) : active ? (
        <p className="widget-empty task-search-empty">Nic nie pasuje do wyszukiwania.</p>
      ) : (
        <p className="widget-empty task-search-hint">Wpisz nazwę albo wybierz filtr, aby znaleźć zadanie.</p>
      )}
    </section>
  )
}
```

> Important: the `TaskSearchBox` needs `logs` to build the status map. Update the props passed in `DashboardView` (Task 6) and `RoomsView` (Task 7) to include `logs={logs}`. (The Task 6/7 snippets above pass categories but not logs — add `logs={logs}` when wiring.)

- [ ] **Step 2: Add CSS**

```css
.task-search {
  background: var(--color-canvas, #fffaf0);
  border: 1px solid var(--color-hairline, #e5e5e5);
  border-radius: var(--radius-lg, 16px);
  padding: var(--space-md, 16px);
  margin-top: var(--space-md, 16px);
  display: flex; flex-direction: column; gap: var(--space-sm, 12px);
}
.task-search-input { display: flex; align-items: center; gap: var(--space-xs, 8px); border: 1px solid var(--color-hairline, #e5e5e5); border-radius: var(--radius-md, 12px); padding: 0 var(--space-sm, 12px); }
.task-search-input input { flex: 1; border: none; background: transparent; padding: var(--space-sm, 12px) 0; font-size: 1rem; }
.task-search-input input:focus { outline: 2px solid var(--color-brand-lavender, #b8a4ed); border-radius: var(--radius-md, 12px); }
.task-search-filters { display: flex; flex-wrap: wrap; gap: var(--space-sm, 12px); }
.task-search-filters label { display: flex; flex-direction: column; gap: 4px; font-size: 0.8125rem; color: var(--color-muted, #6a6a6a); flex: 1 1 140px; }
.task-search-filters select { padding: var(--space-xs, 8px); border: 1px solid var(--color-hairline, #e5e5e5); border-radius: var(--radius-md, 12px); background: var(--color-canvas, #fffaf0); }
.task-search-empty, .task-search-hint { color: var(--color-muted, #6a6a6a); }
```

- [ ] **Step 3: Verify**

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/TaskSearchBox.tsx frontend/src/index.css
git commit -m "feat(stage10): wyszukiwarka zadań z filtrami i odhaczaniem"
```

---

## Task 10: Wire routes + nav in `App.tsx`

**Files:**
- Modify: `frontend/src/App.tsx`

**Interfaces:**
- Consumes: `RoomsView` (Task 7), `RoomDetailView` (Task 8).
- Produces: `/pomieszczenia` renders `RoomsView`; `/pomieszczenia/:id` renders `RoomDetailView`; sidebar label `Pokoje` → `Pomieszczenia`; detail route stays highlighted under `Pomieszczenia`.

- [ ] **Step 1: Rename sidebar label**

In `frontend/src/App.tsx`, the `/pomieszczenia` route entry has `label: 'Pokoje'`. Change to `label: 'Pomieszczenia'`. Also update its `summary` and `emptyState` (it currently says the full view arrives in stage 10 — that's now done, so replace):

Find:
```tsx
  {
    path: '/pomieszczenia',
    label: 'Pokoje',
    title: 'Pomieszczenia',
    eyebrow: 'Obszary',
    summary: 'Przegląd stanu pomieszczeń w domu.',
    emptyState:
      'Pełny widok pomieszczeń powstanie w etapie 10. Statusy zadań są już dostępne w Dzisiaj, Zaległe i katalogu zadań. Zarządzanie słownikiem pomieszczeń jest w Ustawienia → Pomieszczenia.',
    accent: 'peach',
    icon: MapPinned,
  },
```

Replace with:
```tsx
  {
    path: '/pomieszczenia',
    label: 'Pomieszczenia',
    title: 'Pomieszczenia',
    eyebrow: 'Obszary',
    summary: 'Przegląd stanu pomieszczeń w domu.',
    emptyState: 'Brak pomieszczeń. Dodaj je w Ustawienia → Pomieszczenia.',
    accent: 'peach',
    icon: MapPinned,
  },
```

- [ ] **Step 2: Import the new views**

Add to the imports at top of `App.tsx`:

```tsx
import { RoomsView } from './views/RoomsView'
import { RoomDetailView } from './views/RoomDetailView'
```

- [ ] **Step 3: Wire routes in `renderMainView`**

In `renderMainView`, the current code has no branch for `/pomieszczenia` or `/pomieszczenia/:id` (it falls through to placeholder). Add these branches before the final `return null`. Parse the id from `path`:

```tsx
    if (path === '/pomieszczenia') {
      return (
        <RoomsView
          householdId={session.household.id}
          userId={session.user.id}
          isDesktop={isDesktop}
          onNavigate={navigate}
        />
      )
    }
    if (path.startsWith('/pomieszczenia/')) {
      const roomId = path.slice('/pomieszczenia/'.length)
      return (
        <RoomDetailView
          householdId={session.household.id}
          userId={session.user.id}
          roomId={roomId}
          isDesktop={isDesktop}
          onNavigate={navigate}
        />
      )
    }
```

- [ ] **Step 4: Keep detail highlighted under `Pomieszczenia`**

`getActiveRoute` already does prefix matching (`path.startsWith(`${route.path}/`)`), so `/pomieszczenia/abc` resolves to the `/pomieszczenia` route. Verify no change needed; if `getActiveRoute` returns the `/` route for detail paths, the prefix sort handles it (longest match wins). No edit expected.

- [ ] **Step 5: Remove the now-unused placeholder button for `/pomieszczenia`**

In the placeholder fallback JSX, the `path === '/pomieszczenia'` block renders a "Zarządzaj pomieszczeniami →" button. Since `/pomieszczenia` now always has a view, this is dead. Leave it (harmless) or delete the conditional. Prefer deleting the `path === '/pomieszczenia' ?` branch to keep code tight:

Find:
```tsx
                {path === '/pomieszczenia' ? (
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => navigate('/ustawienia/pomieszczenia')}
                  >
                    Zarządzaj pomieszczeniami →
                  </button>
                ) : null}
```
Remove that block.

- [ ] **Step 6: Verify**

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```
Expected: build passes; `/` shows widget dashboard, `/pomieszczenia` shows list, `/pomieszczenia/:id` shows detail.

- [ ] **Step 7: Manual checklist (give to user, do not run browser checks)**

- [ ] `/` (Start) shows compact header "Start / Szybki przegląd domu i zadań", no big hero box dominating, widget grid (1 col mobile, 2 col tablet, 3 col desktop).
- [ ] Each widget shows ≤ 3 items + a link.
- [ ] Search box at top of `/` filters by name/room/category/size; "Zrobione" works and list refreshes without reload.
- [ ] Expandable rooms on `/` collapse/expand; expanded shows Najlepsze teraz / Szybkie / Zaległe with Zrobione; "Pokaż wszystko" → `/pomieszczenia/:id`.
- [ ] `/pomieszczenia` sidebar label reads "Pomieszczenia"; list shows status pills (OK / Do ogarnięcia / Zaniedbane) and counts; clicking a row → detail.
- [ ] Room detail shows quick/overdue/big/all groups + recent logs + working Zrobione.
- [ ] Completing a task anywhere updates dashboard/rooms/history counts instantly (React Query invalidation).

- [ ] **Step 8: Commit**

```bash
git add frontend/src/App.tsx
git commit -m "feat(stage10): podłącz widoki Pomieszczenia i szczegół, ujednolić etykietę w nawigacji"
```

---

## Task 11: Etap 10 closeout — verification + DOX

**Files:**
- Modify: `frontend/AGENTS.md`, `docs/ROADMAP.md`

- [ ] **Step 1: Mark Etap 10 done in `docs/ROADMAP.md`**

Change the Etap 10 heading from `## Etap 10 - Dashboard, pomieszczenia i wyszukiwanie` to `## Etap 10 - Dashboard, pomieszczenia i wyszukiwanie - zrobione`.

- [ ] **Step 2: Update `frontend/AGENTS.md` Local Contracts**

Add a bullet under "Local Contracts" documenting the new scope:

```markdown
* Dashboard `Start` (`/`) is a widget dashboard, not a task list. Widget max 3 items.
* `useCompleteTask` hook is the single completion path for all `Zrobione` buttons.
* Room status logic lives in `frontend/src/lib/roomStatus.ts` (deterministic, outside JSX).
* `/pomieszczenia` = list view; `/pomieszczenia/:id` = detail. Sidebar label is `Pomieszczenia`.
```

- [ ] **Step 3: Full verification**

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```
Expected: all pass. Optional: `node --test --experimental-strip-types frontend/src/lib/roomStatus.test.ts`.

- [ ] **Step 4: Commit**

```bash
git add docs/ROADMAP.md frontend/AGENTS.md
git commit -m "docs(stage10): oznacz Etap 10 jako zrobiony, zaktualizuj kontrakt frontendu"
```

---

## Task 12: `statistics.ts` pure aggregations

**Files:**
- Create: `frontend/src/lib/statistics.ts`

**Interfaces:**
- Consumes: `TaskLog`, `Task`, `TaskCategory`, `weekScore` helpers, `getRoomStatusSummary` (roomStatus), `TaskStatusInfo`.
- Produces: `getWeekDailyPoints(logs)`, `getMonthSummary(logs)`, `getTopTasks(logs, limit)`, `getNeglectedRooms(rooms, tasks, statusMap, logs, limit)`, `getTopUserScores` (reuse `scorePerUser`).

- [ ] **Step 1: Write the module**

```ts
import { addDays, format, startOfWeek, startOfMonth, endOfMonth, isWithinInterval, parseISO } from 'date-fns'
import type { TaskLog } from './taskLogs'
import type { Task, Room } from './tasks'
import type { TaskStatusInfo } from './taskStatus'
import { getRoomStatusSummary, type RoomStatusInfo } from './roomStatus'

export interface DayPoint {
  date: string // yyyy-MM-dd
  label: string // e.g. "Pn"
  points: number
  tasks: number
}

const WEEKDAY_LABELS = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd']

// Punkty dzień po dniu dla tygodnia zawierającego `now`. Poniedziałek–niedziela.
export function getWeekDailyPoints(logs: TaskLog[], now: Date = new Date()): DayPoint[] {
  const start = startOfWeek(now, { weekStartsOn: 1 })
  const days: DayPoint[] = []
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i)
    days.push({
      date: format(d, 'yyyy-MM-dd'),
      label: WEEKDAY_LABELS[i],
      points: 0,
      tasks: 0,
    })
  }
  const byDate = new Map(days.map((d) => [d.date, d]))
  for (const log of logs) {
    const day = log.completed_at?.slice(0, 10)
    if (!day) continue
    const bucket = byDate.get(day)
    if (!bucket) continue
    bucket.points += Number.isFinite(log.points_snapshot) ? log.points_snapshot : 0
    bucket.tasks += 1
  }
  return days
}

export interface MonthSummary {
  monthLabel: string
  totalPoints: number
  tasksCount: number
  bestDay: { date: string; points: number } | null
  daily: DayPoint[]
}

// Podsumowanie bieżącego miesiąca: suma, liczba zadań, najlepszy dzień, wykres dzienny.
export function getMonthSummary(logs: TaskLog[], now: Date = new Date()): MonthSummary {
  const start = startOfMonth(now)
  const end = endOfMonth(now)
  const interval = { start, end }
  const dailyMap = new Map<string, { points: number; tasks: number }>()

  let totalPoints = 0
  let tasksCount = 0
  for (const log of logs) {
    const ts = log.completed_at ? parseISO(log.completed_at) : null
    if (!ts || !isWithinInterval(ts, interval)) continue
    const day = format(ts, 'yyyy-MM-dd')
    const p = Number.isFinite(log.points_snapshot) ? log.points_snapshot : 0
    totalPoints += p
    tasksCount += 1
    const cur = dailyMap.get(day) ?? { points: 0, tasks: 0 }
    cur.points += p
    cur.tasks += 1
    dailyMap.set(day, cur)
  }

  let bestDay: MonthSummary['bestDay'] = null
  for (const [date, v] of dailyMap) {
    if (!bestDay || v.points > bestDay.points) bestDay = { date, points: v.points }
  }

  // Daily series across the month for a line chart.
  const daily: DayPoint[] = []
  const cursor = new Date(start)
  let idx = 0
  while (cursor <= end) {
    const date = format(cursor, 'yyyy-MM-dd')
    const v = dailyMap.get(date) ?? { points: 0, tasks: 0 }
    daily.push({ date, label: String(++idx), points: v.points, tasks: v.tasks })
    cursor.setDate(cursor.getDate() + 1)
  }

  return { monthLabel: format(now, 'LLLL yyyy'), totalPoints, tasksCount, bestDay, daily }
}

export interface TopTask {
  taskId: string
  name: string
  count: number
  points: number
}

// Najczęściej wykonywane zadania w zbiorze logów.
export function getTopTasks(logs: TaskLog[], limit = 5): TopTask[] {
  const acc = new Map<string, TopTask>()
  for (const log of logs) {
    const id = log.task
    const name = log.task_name_snapshot ?? log.expand?.task?.name ?? '—'
    const p = Number.isFinite(log.points_snapshot) ? log.points_snapshot : 0
    const cur = acc.get(id) ?? { taskId: id, name, count: 0, points: 0 }
    cur.count += 1
    cur.points += p
    acc.set(id, cur)
  }
  return Array.from(acc.values())
    .sort((a, b) => b.count - a.count || b.points - a.points)
    .slice(0, limit)
}

// Najbardziej zaniedbane pomieszczenia — używa tej samej logiki statusu.
export function getNeglectedRooms(
  rooms: Room[],
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  logs: TaskLog[],
  limit = 5,
): RoomStatusInfo[] {
  const summaries = getRoomStatusSummary(rooms, tasks, statusMap, logs)
  return summaries
    .filter((s) => s.status !== 'ok')
    .slice(0, limit)
}
```

- [ ] **Step 2: Verify**

```bash
cd frontend && npm run typecheck && npm run lint
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/lib/statistics.ts
git commit -m "feat(stage11): czyste agregacje statystyk (tydzień, miesiąc, top zadania, zaniedbane)"
```

---

## Task 13: Charts components

**Files:**
- Create: `frontend/src/components/charts/WeekPointsChart.tsx`
- Create: `frontend/src/components/charts/CategoryChart.tsx`
- Create: `frontend/src/components/charts/MonthPointsChart.tsx`

**Interfaces:**
- Consumes: `recharts` (`BarChart`, `Bar`, `XAxis`, `YAxis`, `Tooltip`, `ResponsiveContainer`, `LineChart`, `Line`, `CartesianGrid`), `DayPoint`, `CategoryScore`, `MonthSummary`.

- [ ] **Step 1: `WeekPointsChart.tsx`**

```tsx
import {
  Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid,
} from 'recharts'
import type { DayPoint } from '../../lib/statistics'

interface Props { data: DayPoint[] }

export function WeekPointsChart({ data }: Props) {
  return (
    <div className="chart-box" aria-label="Punkty dzień po dniu">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={32} />
          <Tooltip
            cursor={{ fill: '#f5f0e0' }}
            formatter={(value: number) => [`${value} pkt`, 'Punkty']}
            labelFormatter={(label) => `Dzień: ${label}`}
          />
          <Bar dataKey="points" fill="#0a0a0a" radius={[6, 6, 0, 0]} maxBarSize={40} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
```

- [ ] **Step 2: `CategoryChart.tsx`**

```tsx
import {
  Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid, Cell,
} from 'recharts'
import type { CategoryScore } from '../../lib/weekScore'
import { categoryKindLabels } from '../../lib/tasks'

const KIND_COLORS: Record<string, string> = {
  cleaning: '#1a3a3a',
  cooking: '#ff4d8b',
  pets: '#b8a4ed',
  other: '#e8b94a',
}

interface Props { data: CategoryScore[] }

export function CategoryChart({ data }: Props) {
  const rows = data.map((c) => ({
    kind: c.kind,
    label: categoryKindLabels[c.kind],
    points: c.points,
    tasks: c.tasksCount,
  }))
  return (
    <div className="chart-box" aria-label="Punkty według kategorii">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 16, left: 24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f0f0f0" />
          <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} />
          <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} fontSize={12} width={80} />
          <Tooltip
            cursor={{ fill: '#f5f0e0' }}
            formatter={(value: number, _name, props) => [`${value} pkt`, `Punkty (${props.payload.tasks} zadań)`]}
          />
          <Bar dataKey="points" radius={[0, 6, 6, 0]} maxBarSize={28}>
            {rows.map((r) => (
              <Cell key={r.kind} fill={KIND_COLORS[r.kind] ?? '#0a0a0a'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
```

- [ ] **Step 3: `MonthPointsChart.tsx`**

```tsx
import {
  Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid,
} from 'recharts'
import type { MonthSummary } from '../../lib/statistics'

interface Props { data: MonthSummary['daily']; monthLabel: string }

export function MonthPointsChart({ data, monthLabel }: Props) {
  return (
    <div className="chart-box" aria-label={`Punkty w miesiącu ${monthLabel}`}>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={11} interval={3} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={32} />
          <Tooltip
            formatter={(value: number) => [`${value} pkt`, 'Punkty']}
            labelFormatter={(label) => `Dzień: ${label}`}
          />
          <Line type="monotone" dataKey="points" stroke="#0a0a0a" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
```

- [ ] **Step 4: Add CSS**

```css
.chart-box { width: 100%; background: var(--color-canvas, #fffaf0); border: 1px solid var(--color-hairline, #e5e5e5); border-radius: var(--radius-lg, 16px); padding: var(--space-sm, 12px); }
```

- [ ] **Step 5: Verify**

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/charts frontend/src/index.css
git commit -m "feat(stage11): wykresy Recharts (tydzień, kategorie, miesiąc)"
```

---

## Task 14: Extend `WeekView.tsx` with statistics + month summary

**Files:**
- Modify: `frontend/src/views/WeekView.tsx`

**Interfaces:**
- Consumes: existing WeekView data + `getWeekDailyPoints`, `getMonthSummary`, `getTopTasks`, `getNeglectedRooms` (statistics), `WeekPointsChart`, `CategoryChart`, `MonthPointsChart`, `useTasks`, `buildTaskStatusMap`, `categoryKindLabels`, `formatPoints`.

- [ ] **Step 1: Add imports** at top of `WeekView.tsx`:

```tsx
import { useTasks } from '../lib/tasks'
import { buildTaskStatusMap } from '../lib/taskStatus'
import {
  getWeekDailyPoints,
  getMonthSummary,
  getTopTasks,
  getNeglectedRooms,
} from '../lib/statistics'
import { WeekPointsChart } from '../components/charts/WeekPointsChart'
import { CategoryChart } from '../components/charts/CategoryChart'
import { MonthPointsChart } from '../components/charts/MonthPointsChart'
import { ROOM_STATUS_LABELS } from '../lib/roomStatus'
```

- [ ] **Step 2: Add data hooks + memos** inside the `WeekView` component (after the existing `logsQuery`/`membersQuery`/`goalQuery` declarations and their derived memos):

```tsx
  const tasksQuery = useTasks(householdId)
  const tasks = tasksQuery.data ?? []
  const logsAll = useMemo(() => logsQuery.data ?? [], [logsQuery.data])
  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logsAll), [tasks, logsAll])
  const rooms = useMemo(() => {
    const seen = new Map<string, NonNullable<(typeof tasks)[number]['expand']>['room']>()
    for (const t of tasks) {
      const r = t.expand?.room
      if (r && !seen.has(r.id)) seen.set(r.id, r)
    }
    return Array.from(seen.values())
  }, [tasks])

  const weekDaily = useMemo(() => getWeekDailyPoints(weekLogs), [weekLogs])
  const monthSummary = useMemo(() => getMonthSummary(logsAll), [logsAll])
  const topTasks = useMemo(() => getTopTasks(weekLogs), [weekLogs])
  const neglectedRooms = useMemo(
    () => getNeglectedRooms(rooms, tasks, statusMap, logsAll),
    [rooms, tasks, statusMap, logsAll],
  )
```

- [ ] **Step 3: Render the new sections** — insert before the closing `</div>` of the `week-view` container (after the existing "Historia tygodnia" section). Keep the existing summary/scores/goal/users/category/history sections; the existing category list can stay as a complement, but add the chart above it.

Add this block (place it after the "Podział według kategorii" `<section>` so the chart visualizes the same data):

```tsx
      <section className="week-section" aria-label="Punkty dzień po dniu">
        <header className="week-section-head">
          <TrendingUp aria-hidden="true" />
          <h2>Punkty w tygodniu</h2>
        </header>
        <WeekPointsChart data={weekDaily} />
      </section>

      <section className="week-section" aria-label="Wykres kategorii">
        <header className="week-section-head">
          <TrendingUp aria-hidden="true" />
          <h2>Wykres kategorii</h2>
        </header>
        <CategoryChart data={categoryScores} />
      </section>

      <section className="week-section" aria-label="Najczęściej wykonywane zadania">
        <header className="week-section-head">
          <ListTodo aria-hidden="true" />
          <h2>Najczęściej wykonywane zadania</h2>
        </header>
        {topTasks.length === 0 ? (
          <p className="catalog-status">Brak wykonań w tym tygodniu.</p>
        ) : (
          <ul className="user-score-list">
            {topTasks.map((t) => (
              <li key={t.taskId} className="user-score-entry">
                <span className="user-score-name">{t.name}</span>
                <span className="user-score-meta">
                  {t.count} wykonań · {formatPoints(t.points)} pkt
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="week-section" aria-label="Najbardziej zaniedbane pomieszczenia">
        <header className="week-section-head">
          <Target aria-hidden="true" />
          <h2>Najbardziej zaniedbane pomieszczenia</h2>
        </header>
        {neglectedRooms.length === 0 ? (
          <p className="catalog-status">Brak zaniedbanych pomieszczeń.</p>
        ) : (
          <ul className="user-score-list">
            {neglectedRooms.map((r) => {
              const name = rooms.find((x) => x.id === r.roomId)?.name ?? '—'
              return (
                <li key={r.roomId} className="user-score-entry">
                  <span className="user-score-name">{name}</span>
                  <span className="user-score-meta">
                    {ROOM_STATUS_LABELS[r.status]} · {r.overdue + r.veryOverdue} zaległych
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="week-section" aria-label="Historia miesiąca">
        <header className="week-section-head">
          <CalendarDays aria-hidden="true" />
          <h2>Historia miesiąca — {monthSummary.monthLabel}</h2>
        </header>
        <ul className="week-summary" aria-label="Podsumowanie miesiąca">
          <li className="summary-tile">
            <p className="summary-value">{formatPoints(monthSummary.totalPoints)} pkt</p>
            <p className="summary-label">Suma w miesiącu</p>
          </li>
          <li className="summary-tile is-muted">
            <p className="summary-value">{monthSummary.tasksCount}</p>
            <p className="summary-label">Wykonane zadania</p>
          </li>
          <li className="summary-tile is-muted">
            <p className="summary-value">
              {monthSummary.bestDay ? formatPoints(monthSummary.bestDay.points) : '—'}
            </p>
            <p className="summary-label">Najlepszy dzień (pkt)</p>
          </li>
        </ul>
        <MonthPointsChart data={monthSummary.daily} monthLabel={monthSummary.monthLabel} />
      </section>
```

> The single-user case is already handled: the existing `scorePerUser` block renders one row for one user, which reads as a plain score, not an empty ranking. No change needed.

- [ ] **Step 4: Verify**

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```

- [ ] **Step 5: Manual checklist (hand to user)**

- [ ] `/tydzien` shows a daily bar chart Mon–Nd for this week.
- [ ] Category bar chart shows points per kind.
- [ ] Top tasks list shows count + points.
- [ ] Neglected rooms list uses the same status logic as `/pomieszczenia`.
- [ ] Month section shows sum, task count, best day, and a line chart of daily points.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/views/WeekView.tsx
git commit -m "feat(stage11): statystyki i wykresy w widoku Tydzień + historia miesiąca"
```

---

## Task 15: Final verification + DOX + roadmap close

**Files:**
- Modify: `docs/ROADMAP.md`, `frontend/AGENTS.md`

- [ ] **Step 1: Mark Etap 11 done**

In `docs/ROADMAP.md`, change `## Etap 11 - Statystyki i wykresy` → `## Etap 11 - Statystyki i wykresy - zrobione`.

- [ ] **Step 2: Update `frontend/AGENTS.md` Work Guidance / Local Contracts**

Add:

```markdown
* Statistics live in `frontend/src/lib/statistics.ts` (pure). Charts use `recharts` (already a dependency) under `frontend/src/components/charts/`.
* PWA and mobile polish remain Etap 12 (not implemented). Do not wire service workers or manifests yet.
```

- [ ] **Step 3: Full verification**

```bash
cd frontend && npm run typecheck && npm run lint && npm run build
```
Expected: all pass.

- [ ] **Step 4: Final manual checklist (hand to user — covers all acceptance criteria)**

- [ ] `Start` is not a long task list — it's a widget dashboard.
- [ ] `Co zrobić teraz?` widget shows ≤ 3 items.
- [ ] Dashboard has expandable rooms; completing from an expanded room works and refreshes.
- [ ] `Pomieszczenia` view is not a placeholder; shows status + counts + top task.
- [ ] Room detail `/pomieszczenia/:id` exists with odhaczanie.
- [ ] Task search exists on `Start` and `Pomieszczenia`; `Zrobione` works from results.
- [ ] Room status is rule-based, no LLM (`roomStatus.ts`).
- [ ] Full recommendations modes (5/15/30, punkty, zaniedbane, większe, weekend) still exist in `recommendations.ts` (unused on `/`, available for a future full recommendations view).
- [ ] Week + month statistics work; charts render.
- [ ] Roadmap shortened: deploy/backup/homelab/reverse-proxy/Tailscale/AI/mobile-push are in "Później"; PWA is the last active stage (Etap 12).
- [ ] typecheck + lint + build pass.

- [ ] **Step 5: Commit**

```bash
git add docs/ROADMAP.md frontend/AGENTS.md
git commit -m "docs(stage11): oznacz Etap 11 jako zrobiony, domknij kontrakty"
```

---

## Self-Review (run after writing, before handoff)

**Spec coverage check:**
- §1 Dashboard `Start` → Task 6 (rewrite), Task 4 (widgets), Task 5 (expandable rooms). ✓
- §2 Pomieszczenia na dashboardzie (expandable) → Task 5 + wired in Task 6. ✓
- §3 Widok `Pomieszczenia` + szczegół → Task 7 (list), Task 8 (detail), Task 10 (routes + label unification `Pokoje`→`Pomieszczenia`). ✓
- §4 Wyszukiwarka → Task 3 (filter), Task 9 (box), wired in Tasks 6 & 7. ✓
- §5 Rekomendacje (keep modes) → unchanged `recommendations.ts`; dashboard only consumes top-3 via Task 4 `RecommendationsWidget`. No removal of modes. ✓
- §6 Status pomieszczeń (deterministic, outside JSX) → Task 1 `roomStatus.ts` + self-check. ✓
- §7 Statystyki i wykresy → Tasks 12, 13, 14 (week daily, per-user via existing block, category, neglected rooms, top tasks, month). Recharts already in deps. ✓
- §8 Nawigacja → Task 10 (label + routes, no new top-level nav item; stats folded into Tydzień). ✓
- §9 UI (color scheme kept, fewer hero boxes, limited lists) → Task 6 compact header + grid; CSS uses DESIGN-clay tokens. ✓
- §10 Roadmapa → Task 0 (rewrite) + Task 11/15 mark-done. ✓
- §11 Kryteria akceptacji → covered by Task 15 checklist. ✓

**Explicitly not implemented (per brief):** PWA, mobile polish as a stage, mobile push, VPS deployment, backup, homelab deployment, reverse proxy, Tailscale/LAN, AI/LLM. All moved to "Później" in Task 0. `vite-plugin-pwa` is already in `package.json` but stays unwired.

**Placeholder scan:** None of the forbidden patterns present. All code blocks contain real code. Where a step references another task's output, exact signatures are given in the Interfaces block.

**Type consistency:** `RoomStatusInfo` fields (`status`, `overdue`, `veryOverdue`, `noHistory`, `shouldDo`, `quick`, `big`, `overduePoints`, `activePoints`, `activeTasks`, `daysSinceActivity`, `lastActivityAt`, `roomId`, `label`) match across Task 1 (definition), Task 5 (expandable card), Task 6 (dashboard), Task 7 (rooms list), Task 8 (detail), Task 12 (neglected rooms). `UseCompleteTaskResult` (`complete`, `isPending`, `pendingId`, `successMsg`, `errorMsg`, `clear`) matches across Task 2 and all consumers. `TaskSearchFilters` (`query`, `roomId`, `categoryId`, `taskType`) matches Task 3 and Task 9. `DayPoint`/`MonthSummary`/`TopTask` match Task 12 and Task 13/14.

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-07-08-stage10-dashboard-rooms-search.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — execute tasks in this session using superpowers:executing-plans, batch execution with checkpoints.

**Recommended sequencing:** Task 0 first (roadmap), then Tasks 1→3 (pure libs, no UI), then Task 2's hook, then Tasks 4→5 (widgets + expandable), Task 9 (search box), then Tasks 6→8 (views depend on widgets + search box), Task 10 (routes), Task 11 (stage 10 closeout). Then Tasks 12→14 (stage 11), Task 15 (closeout). Build will fail mid-sequence if views are added before their dependencies — execute in the listed order to keep every commit green, or temporarily gate unfinished imports.

**Which approach?**
