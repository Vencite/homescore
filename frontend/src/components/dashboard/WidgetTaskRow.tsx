import { describeLastDone, getTodayLogId } from '../../lib/taskStatus'
import type { Task } from '../../lib/tasks'
import type { TaskLog } from '../../lib/taskLogs'
import { formatPoints } from '../../lib/weekScore'
import { CompleteButton } from '../CompleteButton'

interface Props {
  task: Task
  reason?: string
  pendingId: string | null
  undoPendingId: string | null
  logs: TaskLog[]
  onComplete: (task: Task) => void
  onUndo: (task: Task) => void
  onToggleNeed: (task: Task) => void
  updatingNeed: boolean
}

export function WidgetTaskRow({ task, reason, pendingId, undoPendingId, logs, onComplete, onUndo, onToggleNeed, updatingNeed }: Props) {
  const ownLog = getTodayLogId(task.id, logs)
  const last = describeLastDone(task.statusInfo)
  return (
    <li className="widget-task-row">
      <div className="widget-task-main">
        <p className="widget-task-name">{task.name}</p>
        <p className="task-meta">
          {[reason ?? task.statusInfo.label, last, task.estimated_minutes ? `${task.estimated_minutes} min` : '',
            `${formatPoints(task.points)} pkt`].filter(Boolean).join(' · ')}
        </p>
        {task.cadence_type === 'on_demand' && (
          <button type="button" className="text-button" disabled={updatingNeed}
            onClick={() => onToggleNeed(task)}>
            {task.needs_done ? 'Usuń oznaczenie' : 'Oznacz do wykonania'}
          </button>
        )}
      </div>
      <CompleteButton task={task} variant="icon" done={Boolean(ownLog)} pending={pendingId === task.id}
        undoPending={Boolean(ownLog) && undoPendingId === ownLog} onDone={onComplete}
        onUndo={ownLog ? onUndo : undefined} />
    </li>
  )
}
