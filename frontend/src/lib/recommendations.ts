import type { Task, Room } from "./tasks";
import type { TaskStatusInfo, TaskStatus } from "./taskStatus";
import type { TaskLog } from "./taskLogs";

export type RecommendationMode =
  | "five_minutes"
  | "fifteen_minutes"
  | "thirty_minutes"
  | "max_points"
  | "most_neglected"
  | "one_big"
  | "weekend";

export const RECOMMENDATION_MODES: RecommendationMode[] = [
  "five_minutes",
  "fifteen_minutes",
  "thirty_minutes",
  "max_points",
  "most_neglected",
  "one_big",
  "weekend",
];

const MODE_LABELS: Record<RecommendationMode, string> = {
  five_minutes: "mam 5 minut",
  fifteen_minutes: "mam 15 minut",
  thirty_minutes: "mam 30 minut",
  max_points: "chcę nabić punkty",
  most_neglected: "chcę ogarnąć najbardziej zaniedbane",
  one_big: "chcę jedno większe zadanie",
  weekend: "weekend",
};

export function getRecommendationModeLabel(mode: RecommendationMode): string {
  return MODE_LABELS[mode];
}

export interface RecommendationContext {
  weekStart: string;
  goalTarget: number | null;
  currentPoints: number;
  roomBacklog: Record<string, RoomBacklogCounts>;
  doneTodayTaskIds: Set<string>;
}

export interface RoomBacklogCounts {
  veryOverdue: number;
  overdue: number;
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

const STATUS_BASE_WEIGHT: Record<TaskStatus, number> = {
  very_overdue: 1000,
  overdue: 600,
  should_do: 400,
  no_history: 300,
  soon: 200,
  ok: 100,
  on_demand: 50,
};

function dedupe(arr: string[]): string[] {
  return Array.from(new Set(arr));
}

function applyModeWeights(
  task: Task,
  statusInfo: TaskStatusInfo,
  context: RecommendationContext,
  mode: RecommendationMode,
  reasons: string[],
): number {
  const isOnDemand = task.cadence_type === "on_demand";
  const isQuick = task.task_type === "quick";
  const isBig = task.task_type === "big";
  const isSeasonal = task.task_type === "seasonal";

  switch (mode) {
    case "five_minutes": {
      if (!isQuick) return -300;
      if (isOnDemand) return -50;
      return 0;
    }
    case "fifteen_minutes": {
      let s = 0;
      if (isQuick) s += 80;
      if (isBig && (statusInfo.status === "overdue" || statusInfo.status === "very_overdue"))
        s += 100;
      return s;
    }
    case "thirty_minutes": {
      let s = 0;
      if (task.task_type === "normal") s += 60;
      if (isBig && (statusInfo.status === "overdue" || statusInfo.status === "very_overdue"))
        s += 120;
      if (isQuick) s += 20;
      return s;
    }
    case "max_points": {
      const missing =
        context.goalTarget != null
          ? Math.max(0, context.goalTarget - context.currentPoints)
          : null;
      if (missing != null && missing > 0) {
        reasons.push("brakuje punktów do celu");
        return Math.min(task.points, missing) * 5;
      }
      return task.points * 2;
    }
    case "most_neglected": {
      if (statusInfo.status === "very_overdue") return 400;
      if (statusInfo.status === "overdue") return 250;
      if (statusInfo.status === "no_history") return 120;
      if (statusInfo.status === "ok") return -400;
      return 0;
    }
    case "one_big": {
      if (isBig) return 300;
      if (isSeasonal) return 150;
      if (isOnDemand && task.points >= 5) return 120;
      if (isQuick) return -300;
      return -100;
    }
    case "weekend": {
      let s = 0;
      if (isBig) s += 150;
      if (isSeasonal) s += 120;
      if (statusInfo.status === "overdue" || statusInfo.status === "very_overdue") s += 120;
      if (isQuick) s -= 80;
      return s;
    }
    default:
      return 0;
  }
}

export function scoreTaskForRecommendation(
  task: Task,
  statusInfo: TaskStatusInfo,
  context: RecommendationContext,
  mode: RecommendationMode,
): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const isOnDemand = task.cadence_type === "on_demand";
  const isDoneToday = context.doneTodayTaskIds.has(task.id);

  let score = STATUS_BASE_WEIGHT[statusInfo.status] ?? 0;

  switch (statusInfo.status) {
    case "very_overdue":
      reasons.push("mocno zaległe");
      break;
    case "overdue":
      reasons.push("zaległe");
      break;
    case "should_do":
      reasons.push("warto zrobić");
      break;
    case "no_history":
      reasons.push("brak historii");
      break;
    default:
      break;
  }
  if (isOnDemand) reasons.push("zadanie na żądanie");

  const pointsBoost = Math.min(task.points, 50) * 2;
  score += pointsBoost;
  if (task.points >= 5) reasons.push("dużo punktów");

  const roomCounts = task.room ? context.roomBacklog[task.room] : undefined;
  if (roomCounts) {
    const backlogBoost =
      roomCounts.veryOverdue * 40 + roomCounts.overdue * 20 + roomCounts.noHistory * 10;
    score += Math.min(backlogBoost, 300);
    if (roomCounts.veryOverdue + roomCounts.overdue >= 3) {
      reasons.push("pomieszczenie ma dużo zaległości");
    }
  }

  score += applyModeWeights(task, statusInfo, context, mode, reasons);

  if (task.task_type === "quick") reasons.push("szybkie zadanie");
  if (task.task_type === "big") reasons.push("duże zadanie");
  if (task.task_type === "seasonal") reasons.push("sezonowe");

  if (isDoneToday) {
    score -= 1500;
    reasons.push("wykonane dzisiaj");
  }

  return { score: Math.max(0, score), reasons: dedupe(reasons) };
}

export function getRecommendedTasks(
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  logs: TaskLog[],
  context: RecommendationContext,
  mode: RecommendationMode,
  limit = 10,
): Recommendation[] {
  void logs;
  const ranked = tasks
    .filter((t) => t.is_active !== false && !t.archived_at)
    .map((task) => {
      const statusInfo = statusMap.get(task.id);
      if (!statusInfo) return null;
      const { score, reasons } = scoreTaskForRecommendation(task, statusInfo, context, mode);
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
      if (b.statusInfo.urgencyScore !== a.statusInfo.urgencyScore)
        return b.statusInfo.urgencyScore - a.statusInfo.urgencyScore;
      if (b.task.points !== a.task.points) return b.task.points - a.task.points;
      return a.task.name.localeCompare(b.task.name, "pl");
    });

  return ranked.slice(0, limit);
}

export function groupRecommendationsByRoom(
  recommendations: Recommendation[],
  rooms: Room[],
): Map<string, Recommendation[]> {
  const byRoom = new Map<string, Recommendation[]>();
  for (const r of recommendations) {
    const roomId = r.room?.id ?? "__no_room";
    if (!byRoom.has(roomId)) byRoom.set(roomId, []);
    byRoom.get(roomId)!.push(r);
  }
  for (const room of rooms) {
    if (!byRoom.has(room.id)) byRoom.set(room.id, []);
  }
  return byRoom;
}

export function getRoomRecommendationSummary(
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  recommendations: Recommendation[],
  rooms: Room[],
): RoomRecommendationSummary[] {
  const topByRoom = new Map<string, Recommendation>();
  for (const r of recommendations) {
    if (!r.room) continue;
    const cur = topByRoom.get(r.room.id);
    if (!cur || r.score > cur.score) topByRoom.set(r.room.id, r);
  }

  const summaries = rooms.map((room) => {
    const roomTasks = tasks.filter(
      (t) => t.is_active !== false && !t.archived_at && t.expand?.room?.id === room.id,
    );
    let veryOverdue = 0,
      needsAttention = 0,
      noHistory = 0,
      quick = 0;
    for (const t of roomTasks) {
      const s = statusMap.get(t.id)?.status;
      if (s === "very_overdue") {
        veryOverdue++;
        needsAttention++;
      } else if (s === "overdue" || s === "should_do") {
        needsAttention++;
      } else if (s === "no_history") {
        noHistory++;
      }
      if (t.task_type === "quick") quick++;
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

  summaries.sort(
    (a, b) =>
      b.veryOverdue - a.veryOverdue ||
      b.needsAttention - a.needsAttention ||
      b.noHistory - a.noHistory ||
      a.room.name.localeCompare(b.room.name, "pl"),
  );
  return summaries;
}

export function buildRoomBacklog(
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
): Record<string, RoomBacklogCounts> {
  const out: Record<string, RoomBacklogCounts> = {};
  for (const t of tasks) {
    if (t.is_active === false || t.archived_at) continue;
    const roomId = t.room;
    if (!out[roomId]) {
      out[roomId] = { veryOverdue: 0, overdue: 0, noHistory: 0, quick: 0, active: 0 };
    }
    const c = out[roomId];
    c.active++;
    const s = statusMap.get(t.id)?.status;
    if (s === "very_overdue") c.veryOverdue++;
    else if (s === "overdue" || s === "should_do") c.overdue++;
    else if (s === "no_history") c.noHistory++;
    if (t.task_type === "quick") c.quick++;
  }
  return out;
}
