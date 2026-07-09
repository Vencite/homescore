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
    const item: GroupedTask = { ...task, todayLogId }

    if (todayLogId) group.done.push(item)
    else group.todo.push(item)

    groups.set(roomId, group)
  }

  return Array.from(groups.values()).sort((a, b) =>
    a.roomName.localeCompare(b.roomName, 'pl'),
  )
}
