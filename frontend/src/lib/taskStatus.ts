import type { Task } from './tasks'
import type { TaskLog } from './taskLogs'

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

export function getTodayLogId(taskId: string, logs: TaskLog[], ownOnly = false): string | null {
  return logs.find((log) => log.task === taskId && log.is_today && (!ownOnly || log.is_mine))?.id ?? null
}

export function buildTaskStatusMap(tasks: Task[]): Map<string, TaskStatusInfo> {
  return new Map(tasks.map((task) => [task.id, task.statusInfo]))
}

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
