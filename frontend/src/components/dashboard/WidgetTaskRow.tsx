import { formatPoints } from '../../lib/weekScore'
import { getTodayLogId } from '../../lib/taskStatus'
import type { Task } from '../../lib/tasks'
import type { TaskLog } from '../../lib/taskLogs'
import { CompleteButton } from '../CompleteButton'
import { RoomIcon } from '../RoomIcon'

interface WidgetTaskRowProps {
  task: Task
  roomName?: string | null
  reason?: string | null
  points?: number
  pendingId?: string | null
  undoPendingId?: string | null
  logs: TaskLog[]
  onComplete: (task: Task) => void
  onUndo: (task: Task) => void
}

export function WidgetTaskRow({
  task,
  roomName,
  reason,
  points,
  pendingId,
  undoPendingId,
  logs,
  onComplete,
  onUndo,
}: WidgetTaskRowProps) {
  const p = points ?? task.points
  const todayLogId = getTodayLogId(task.id, logs)
  const ownLogId = getTodayLogId(task.id, logs, true)
  const room = task.expand?.room
  return (
    <li className="widget-task-row">
      <RoomIcon icon={room?.icon} label={roomName ?? room?.name} />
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
      <CompleteButton
        task={task}
        variant="icon"
        done={Boolean(todayLogId)}
        pending={pendingId === task.id}
        undoPending={undoPendingId === ownLogId}
        onDone={onComplete}
        onUndo={ownLogId ? onUndo : undefined}
      />
    </li>
  )
}
