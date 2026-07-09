// Etap 8 - deterministyczne statusy zadań na podstawie daty.
// Czyste funkcje, bez Reacta. Brak LLM, brak rekomendacji.
//
// Reguły (zgodne z docs/RECOMMENDATION_LOGIC.md):
//   Pobierz najnowszy task_logs.completed_at.
//   Brak -> no_history (wymaga uwagi, ale NIE zalegle).
//   Licz dni kalendarzowo date-fns; ujemne -> 0.
//   Progi dla interval_days = i (i >= 1):
//     ok          gdy daysSinceLastDone <= floor(i * 0.75)
//     soon        gdy daysSinceLastDone <= i
//     should_do   gdy daysSinceLastDone <= floor(i * 1.5)
//     overdue     gdy daysSinceLastDone <= i * 2
//     very_overdue gdy daysSinceLastDone > i * 2
//
//   Przyklad i = 7:
//     brak logow        -> no_history
//     0,1,2,3,4,5       -> ok
//     6,7               -> soon
//     8,9,10            -> should_do
//     11,12,13,14       -> overdue
//     15+               -> very_overdue
//
//   Edge cases:
//     - przyszla data logu (daysSince < 0) -> traktuj jako 0 (ok).
//     - niepoprawny interval (< 1, NaN) -> fallback 'soon', NIE crash, NIE very_overdue.
//     - wiele logow tego samego zadania -> najnowszy completed_at (listTaskLogs sort -completed_at).
//     - no_history: lastCompletedAt=null, daysSinceLastDone=null.

import { differenceInCalendarDays } from "date-fns";
import type { Task, TaskType } from "./tasks";
import type { TaskLog } from "./taskLogs";

export type TaskStatus =
  | "no_history"
  | "ok"
  | "soon"
  | "should_do"
  | "overdue"
  | "very_overdue"
  | "on_demand";

export interface TaskStatusInfo {
  status: TaskStatus;
  label: string;
  lastCompletedAt: string | null;
  daysSinceLastDone: number | null;
  intervalDays: number;
  urgencyScore: number;
}

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  no_history: "brak historii",
  ok: "ok",
  soon: "zbliża się",
  should_do: "warto zrobić",
  overdue: "zaległe",
  very_overdue: "mocno zaległe",
  on_demand: "na żądanie",
};

// Waga dla sortowania pilnosci (im wyzej, tym wazniejsze).
// Kolejnosc: very_overdue > overdue > should_do > no_history > soon > ok.
export const TASK_STATUS_SORT_WEIGHT: Record<TaskStatus, number> = {
  very_overdue: 600,
  overdue: 500,
  should_do: 400,
  no_history: 300,
  soon: 200,
  ok: 100,
  on_demand: 50,
};

const TASK_TYPE_BOOST: Record<TaskType, number> = {
  quick: 10,
  normal: 5,
  big: 0,
  seasonal: 0,
};

// Ponytail: interval <= 0 uznajemy za niepoprawny. W bazie min1, ale guard defensywnie.
const INVALID_INTERVAL_FALLBACK_STATUS: TaskStatus = "soon";

export function getTaskStatusLabel(status: TaskStatus): string {
  return TASK_STATUS_LABELS[status];
}

export function getTaskStatusSortWeight(status: TaskStatus): number {
  return TASK_STATUS_SORT_WEIGHT[status];
}

// Zwraca najnowszy completed_at (ISO) dla zadania.
// logs sa posortowane -completed_at przez listTaskLogs, wiec pierwszy match wygrywa.
export function getTaskLastCompletion(
  taskId: string,
  logs: TaskLog[]
): string | null {
  for (const log of logs) {
    if (log.task === taskId && log.completed_at) {
      return log.completed_at;
    }
  }
  return null;
}

// Najnowszy log wykonania z dzisiejszego dnia (kalendarzowo) dla zadania.
// logs sa posortowane -completed_at,-created, wiec pierwszy match wygrywa.
// null gdy brak dziennego logu. Uzywane do stanu "gotowe dzis" + cofniecia.
export function getTodayLogId(
  taskId: string,
  logs: TaskLog[],
  now: Date = new Date()
): string | null {
  for (const log of logs) {
    if (log.task !== taskId) continue
    const d = new Date(log.completed_at)
    if (Number.isNaN(d.getTime())) continue
    if (differenceInCalendarDays(now, d) === 0) return log.id
  }
  return null
}

// Licz dni kalendarzowo od ostatniego wykonania.
// null gdy brak daty. Ujemne (przyszla data) -> 0.
export function getDaysSinceLastCompletion(
  lastCompletedAt: string | null,
  now: Date = new Date()
): number | null {
  if (!lastCompletedAt) return null;
  const parsed = new Date(lastCompletedAt);
  if (Number.isNaN(parsed.getTime())) return null;
  const days = differenceInCalendarDays(now, parsed);
  return days < 0 ? 0 : days;
}

function computeStatusFromDays(
  days: number,
  interval: number
): TaskStatus {
  if (!Number.isFinite(interval) || interval < 1) {
    return INVALID_INTERVAL_FALLBACK_STATUS;
  }
  if (days <= Math.floor(interval * 0.75)) return "ok";
  if (days <= interval) return "soon";
  if (days <= Math.floor(interval * 1.5)) return "should_do";
  if (days <= interval * 2) return "overdue";
  return "very_overdue";
}

// Glowna funkcja statusu. Zwraca pelny obiekt, NIE string.
// lastCompletedAt=null -> no_history (bez wzgledu na interval).
export function getTaskStatus(
  task: Pick<Task, "interval_days" | "task_type" | "priority">,
  lastCompletedAt: string | null,
  now: Date = new Date()
): TaskStatusInfo {
  const intervalDays = Number.isFinite(task.interval_days)
    ? task.interval_days
    : NaN;
  const intervalValid = Number.isFinite(intervalDays) && intervalDays >= 1;

  if (!lastCompletedAt) {
    return {
      status: "no_history",
      label: TASK_STATUS_LABELS.no_history,
      lastCompletedAt: null,
      daysSinceLastDone: null,
      intervalDays: intervalValid ? intervalDays : NaN,
      urgencyScore: computeUrgencyScore(
        "no_history",
        task.priority ?? 0,
        0,
        task.task_type
      ),
    };
  }

  const days = getDaysSinceLastCompletion(lastCompletedAt, now) ?? 0;
  const status = computeStatusFromDays(days, intervalDays);
  return {
    status,
    label: TASK_STATUS_LABELS[status],
    lastCompletedAt,
    daysSinceLastDone: days,
    intervalDays: intervalValid ? intervalDays : NaN,
    urgencyScore: computeUrgencyScore(
      status,
      task.priority ?? 0,
      days,
      task.task_type
    ),
  };
}

// urgencyScore = sortWeight*1000 + priority*10 + daysClamped + taskTypeBoost.
// Wylicatek przy sortowaniu neutralnym (Dzisiaj/Zalegle/Szybkie).
export function computeUrgencyScore(
  status: TaskStatus,
  priority: number,
  daysSinceLastDone: number,
  taskType: TaskType
): number {
  const weight = TASK_STATUS_SORT_WEIGHT[status];
  const safePriority = Number.isFinite(priority) && priority > 0 ? priority : 0;
  const safeDays =
    Number.isFinite(daysSinceLastDone) && daysSinceLastDone > 0
      ? Math.min(daysSinceLastDone, 9999)
      : 0;
  const typeBoost = TASK_TYPE_BOOST[taskType] ?? 0;
  return weight * 1000 + safePriority * 10 + safeDays + typeBoost;
}

// Indeksuje statusy dla listy zadan + logow gospodarstwa.
// Zadania on_demand (cadence_type='on_demand') dostaja neutralny status
// 'on_demand' bez matematyki dat — nigdy nie sa zalegle.
export function buildTaskStatusMap(
  tasks: Pick<Task, "id" | "interval_days" | "task_type" | "priority" | "cadence_type">[],
  logs: TaskLog[],
  now: Date = new Date()
): Map<string, TaskStatusInfo> {
  const map = new Map<string, TaskStatusInfo>();
  for (const task of tasks) {
    if (task.cadence_type === "on_demand") {
      const priority = task.priority ?? 0;
      map.set(task.id, {
        status: "on_demand",
        label: TASK_STATUS_LABELS.on_demand,
        lastCompletedAt: getTaskLastCompletion(task.id, logs),
        daysSinceLastDone: null,
        intervalDays: NaN,
        urgencyScore: computeUrgencyScore(
          "on_demand",
          priority,
          0,
          task.task_type
        ),
      });
      continue;
    }
    const last = getTaskLastCompletion(task.id, logs);
    map.set(task.id, getTaskStatus(task, last, now));
  }
  return map;
}

// Sortowanie po pilnosci (urgencyScore desc), nastepnie nazwa pl (localeCompare).
// caller przekazuje nazwe zadania przez task.name.
export function sortTasksByUrgency<
  T extends { id: string; name: string }
>(tasks: T[], statusMap: Map<string, TaskStatusInfo>): T[] {
  return [...tasks].sort((a, b) => {
    const sa = statusMap.get(a.id)?.urgencyScore ?? 0;
    const sb = statusMap.get(b.id)?.urgencyScore ?? 0;
    if (sb !== sa) return sb - sa;
    return a.name.localeCompare(b.name, "pl");
  });
}

// Pomocniczy tekst UI: "ostatnio: dzis / N dni temu / brak historii".
export function describeLastDone(
  info: Pick<TaskStatusInfo, "daysSinceLastDone">
): string {
  const days = info.daysSinceLastDone;
  if (days === null) return "brak historii";
  if (days === 0) return "ostatnio: dzis";
  if (days === 1) return "ostatnio: 1 dzien temu";
  if (days < 5) return `ostatnio: ${days} dni temu`;
  return `ostatnio: ${days} dni temu`;
}
