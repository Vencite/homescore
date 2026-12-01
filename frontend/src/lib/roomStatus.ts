// Etap 10 - deterministyczny status pomieszczenia. Czyste funkcje, bez JSX, bez LLM.
import { differenceInCalendarDays, parseISO } from "date-fns";
import type { Task, Room } from "./tasks";
import type { TaskLog } from "./taskLogs";
import type { TaskStatusInfo } from "./taskStatus";

export type RoomStatus = "ok" | "needs_attention" | "neglected";

export const ROOM_STATUS_LABELS: Record<RoomStatus, string> = {
  ok: "OK",
  needs_attention: "Do ogarnięcia",
  neglected: "Zaniedbane",
};

export interface RoomStatusInfo {
  roomId: string;
  status: RoomStatus;
  label: string;
  activeTasks: number;
  veryOverdue: number;
  overdue: number;
  noHistory: number;
  shouldDo: number;
  quick: number;
  big: number;
  overduePoints: number;
  activePoints: number;
  daysSinceActivity: number | null;
  lastActivityAt: string | null;
}

// Dni od ostatniego completed_at dowolnego logu w pomieszczeniu. null gdy brak logow.
export function getDaysSinceRoomActivity(
  roomId: string,
  logs: TaskLog[],
  now: Date = new Date()
): { days: number | null; lastActivityAt: string | null } {
  let latest: string | null = null;
  for (const log of logs) {
    if (log.planned || log.expand?.task?.room !== roomId) continue;
    if (!log.completed_at) continue;
    if (!latest || log.completed_at > latest) latest = log.completed_at;
  }
  if (!latest) return { days: null, lastActivityAt: null };
  const parsed = parseISO(latest);
  if (Number.isNaN(parsed.getTime())) return { days: null, lastActivityAt: latest };
  const d = differenceInCalendarDays(now, parsed);
  return { days: d < 0 ? 0 : d, lastActivityAt: latest };
}

export function getRoomStatus(
  roomId: string,
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  logs: TaskLog[],
  now: Date = new Date()
): RoomStatusInfo {
  let activeTasks = 0,
    veryOverdue = 0,
    overdue = 0,
    noHistory = 0,
    shouldDo = 0,
    quick = 0,
    big = 0,
    overduePoints = 0,
    activePoints = 0;

  for (const t of tasks) {
    if (t.is_active === false || t.archived_at) continue;
    if (t.room !== roomId) continue;
    activeTasks++;
    activePoints += Number.isFinite(t.points) ? t.points : 0;
    if (t.task_type === "quick") quick++;
    if (t.task_type === "big") big++;
    const info = statusMap.get(t.id);
    if (!info) continue;
    const s = info.status;
    if (s === "very_overdue") {
      veryOverdue++;
      overduePoints += Number.isFinite(t.points) ? t.points : 0;
    } else if (s === "overdue") {
      overdue++;
      overduePoints += Number.isFinite(t.points) ? t.points : 0;
    } else if (s === "no_history") {
      noHistory++;
    } else if (s === "should_do") {
      shouldDo++;
    }
  }

  const { days, lastActivityAt } = getDaysSinceRoomActivity(roomId, logs, now);
  const overdueTotal = overdue + veryOverdue;

  let status: RoomStatus = "ok";
  if (
    veryOverdue >= 1 ||
    overduePoints >= 20 ||
    overdueTotal >= 5 ||
    (days !== null && days >= 30)
  ) {
    status = "neglected";
  } else if (
    overdueTotal >= 1 ||
    noHistory >= 1 ||
    shouldDo >= 1 ||
    (days !== null && days >= 14)
  ) {
    status = "needs_attention";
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
  };
}

export function getRoomStatusSummary(
  rooms: Room[],
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  logs: TaskLog[],
  now: Date = new Date()
): RoomStatusInfo[] {
  const out = rooms.map((room) => getRoomStatus(room.id, tasks, statusMap, logs, now));
  // Sort: neglected > needs_attention > ok, then more overdue points, then name.
  const weight: Record<RoomStatus, number> = {
    neglected: 3,
    needs_attention: 2,
    ok: 1,
  };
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
}

export function countRoomStatuses(summaries: RoomStatusInfo[]): {
  ok: number;
  needsAttention: number;
  neglected: number;
} {
  let ok = 0,
    needsAttention = 0,
    neglected = 0;
  for (const s of summaries) {
    if (s.status === "ok") ok++;
    else if (s.status === "needs_attention") needsAttention++;
    else neglected++;
  }
  return { ok, needsAttention, neglected };
}

// Pomocniczy tekst UI: "ostatnio: dzis / N dni temu / brak aktywnosci".
export function describeRoomActivity(days: number | null): string {
  if (days === null) return "brak aktywności";
  if (days === 0) return "ostatnio: dzisiaj";
  if (days === 1) return "ostatnio: 1 dzień temu";
  return `ostatnio: ${days} dni temu`;
}
