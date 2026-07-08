import { Check } from 'lucide-react'
import { describeLastDone, TASK_STATUS_LABELS } from '../lib/taskStatus'
import { describeCadence, taskTypeLabels } from '../lib/tasks'
import { formatPoints } from '../lib/weekScore'
import type { Recommendation } from '../lib/recommendations'
import type { Task } from '../lib/tasks'

interface RecommendationCardProps {
  recommendation: Recommendation
  onComplete: (task: Task) => void
  isCompleting: boolean
}

export function RecommendationCard({
  recommendation,
  onComplete,
  isCompleting,
}: RecommendationCardProps) {
  const { task, statusInfo, reasons, room, category } = recommendation
  const lastDone = describeLastDone(statusInfo)

  return (
    <li className="task-item rec-item">
      <div className="task-main">
        <div className="task-headline">
          <h3>{task.name}</h3>
          <span className="points-pill">{formatPoints(task.points)} pkt</span>
          <span className={`status-pill status-${statusInfo.status}`}>
            {TASK_STATUS_LABELS[statusInfo.status]}
          </span>
        </div>
        <ul className="task-meta">
          {room ? <li>{room.name}</li> : null}
          {category ? <li>{category.name}</li> : null}
          <li>{taskTypeLabels[task.task_type]}</li>
          <li>{describeCadence(task)}</li>
          {lastDone ? <li>{lastDone}</li> : null}
        </ul>
        {reasons.length > 0 ? (
          <ul className="rec-reasons">
            {reasons.map((r) => (
              <li key={r} className="rec-reason">
                {r}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="task-actions">
        <button
          type="button"
          className="primary-button today-done"
          onClick={() => onComplete(task)}
          disabled={isCompleting}
        >
          <Check size={18} /> Zrobione
        </button>
      </div>
    </li>
  )
}
