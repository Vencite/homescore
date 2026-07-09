import { Check } from 'lucide-react'
import { formatPoints } from '../../lib/weekScore'
import type { Task } from '../../lib/tasks'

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
        disabled={pendingId === task.id}
        aria-label={`Zrobione: ${task.name}`}
      >
        <Check size={16} />
      </button>
    </li>
  )
}
