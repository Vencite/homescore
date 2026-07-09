import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getRoomStatus,
  getDaysSinceRoomActivity,
  ROOM_STATUS_LABELS,
} from "./roomStatus.ts";
import type { Task } from "./tasks.ts";
import type { TaskLog } from "./taskLogs.ts";
import type { TaskStatusInfo } from "./taskStatus.ts";

const NOW = new Date("2026-07-08T00:00:00Z");

function mkTask(id: string, roomId: string, type: Task["task_type"], points = 1): Task {
  return {
    id,
    household: "h",
    room: roomId,
    category: "c",
    name: id,
    points,
    task_type: type,
    cadence_type: "interval",
    interval_days: 7,
    counts_toward_weekly_goal: true,
    is_active: true,
    created_by: "u",
  } as Task;
}
function info(status: TaskStatusInfo["status"]): TaskStatusInfo {
  return {
    status,
    label: status,
    lastCompletedAt: null,
    daysSinceLastDone: null,
    intervalDays: 7,
    urgencyScore: 0,
  } as TaskStatusInfo;
}

test("room with only ok tasks and recent activity is ok", () => {
  const tasks = [mkTask("t1", "r1", "normal")];
  const sm = new Map([["t1", info("ok")]]);
  const logs = [
    {
      task: "t1",
      expand: { task: { room: "r1" } },
      completed_at: "2026-07-07T00:00:00Z",
    } as TaskLog,
  ];
  const r = getRoomStatus("r1", tasks, sm, logs, NOW);
  assert.equal(r.status, "ok");
  assert.equal(r.label, ROOM_STATUS_LABELS.ok);
});

test("one very_overdue -> neglected", () => {
  const tasks = [mkTask("t1", "r1", "normal", 3)];
  const sm = new Map([["t1", info("very_overdue")]]);
  const r = getRoomStatus("r1", tasks, sm, [], NOW);
  assert.equal(r.status, "neglected");
  assert.equal(r.veryOverdue, 1);
  assert.equal(r.overduePoints, 3);
});

test("overduePoints >= 20 -> neglected even if no very_overdue", () => {
  const tasks = [mkTask("t1", "r1", "normal", 25)];
  const sm = new Map([["t1", info("overdue")]]);
  const r = getRoomStatus("r1", tasks, sm, [], NOW);
  assert.equal(r.status, "neglected");
});

test("NaN points are guarded on overduePoints", () => {
  const tasks = [mkTask("t1", "r1", "normal", Number.NaN)];
  const sm = new Map([["t1", info("very_overdue")]]);
  const r = getRoomStatus("r1", tasks, sm, [], NOW);
  assert.equal(r.veryOverdue, 1);
  assert.equal(r.overduePoints, 0);
  assert.equal(r.activePoints, 0);
});

test("one no_history -> needs_attention", () => {
  const tasks = [mkTask("t1", "r1", "normal")];
  const sm = new Map([["t1", info("no_history")]]);
  const r = getRoomStatus("r1", tasks, sm, [], NOW);
  assert.equal(r.status, "needs_attention");
});

test("inactivity >= 30 days with ok tasks -> neglected", () => {
  const tasks = [mkTask("t1", "r1", "normal")];
  const sm = new Map([["t1", info("ok")]]);
  const logs = [
    {
      task: "t1",
      expand: { task: { room: "r1" } },
      completed_at: "2026-06-01T00:00:00Z",
    } as TaskLog,
  ];
  const r = getRoomStatus("r1", tasks, sm, logs, NOW);
  assert.equal(r.status, "neglected");
});

test("inactivity 14-29 days with ok tasks -> needs_attention", () => {
  const tasks = [mkTask("t1", "r1", "normal")];
  const sm = new Map([["t1", info("ok")]]);
  const logs = [
    {
      task: "t1",
      expand: { task: { room: "r1" } },
      completed_at: "2026-06-24T00:00:00Z",
    } as TaskLog,
  ];
  const r = getRoomStatus("r1", tasks, sm, logs, NOW);
  assert.equal(r.status, "needs_attention");
});

test("getDaysSinceRoomActivity null when no logs", () => {
  const { days } = getDaysSinceRoomActivity("r1", [], NOW);
  assert.equal(days, null);
});
