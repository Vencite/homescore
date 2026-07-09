import { useMemo } from 'react'
import { Zap } from 'lucide-react'
import {
  categoryKindLabels,
  describeInterval,
  useTasks,
  type Task,
} from '../lib/tasks'
import { useTaskLogs } from '../lib/taskLogs'
import { useCompleteTask } from '../lib/useCompleteTask'
import {
  buildTaskStatusMap,
  describeLastDone,
  getTodayLogId,
  sortTasksByUrgency,
} from '../lib/taskStatus'
import { CompleteButton } from '../components/CompleteButton'

type QuickPointsViewProps = {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

export function QuickPointsView({ householdId, userId }: QuickPointsViewProps) {
  const tasksQuery = useTasks(householdId, false)
  const logsQuery = useTaskLogs(householdId, {})
  const complete = useCompleteTask(householdId, userId)

  const allTasks = tasksQuery.data ?? []
  const logs = logsQuery.data ?? []
  const quickTasks = useMemo(
    () => allTasks.filter((t) => t.task_type === 'quick'),
    [allTasks]
  )
  const statusMap = useMemo(
    () => buildTaskStatusMap(quickTasks, logs),
    [quickTasks, logs]
  )
  const sortedTasks = useMemo(
    () => sortTasksByUrgency(quickTasks, statusMap),
    [quickTasks, statusMap]
  )

  const handleUndo = (task: Task) => {
    const logId = getTodayLogId(task.id, logs)
    if (logId) void complete.undo(logId, task.name)
  }

  if (tasksQuery.isLoading || logsQuery.isLoading) {
    return <p className="catalog-status">Ładowanie zadań…</p>
  }
  if (tasksQuery.isError || logsQuery.isError) {
    return (
      <p className="form-error">Nie udało się pobrać zadań. Spróbuj ponownie.</p>
    )
  }

  if (sortedTasks.length === 0) {
    return (
      <article className="info-card quick-empty">
        <Zap aria-hidden="true" />
        <h3>Brak szybkich zadań</h3>
        <p>Dodaj zadania typu „Szybkie” w katalogu, by pojawiły się tutaj.</p>
      </article>
    )
  }

  return (
    <div className="quick-view">
      {complete.successMsg ? (
        <p className="success-toast" role="status">
          {complete.successMsg}
        </p>
      ) : null}
      {complete.errorMsg ? (
        <p className="form-error" role="alert">
          {complete.errorMsg}
        </p>
      ) : null}
      <ul className="task-list" aria-label="Szybkie zadania">
        {sortedTasks.map((task) => {
          const roomName = task.expand?.room?.name ?? '—'
          const categoryName = task.expand?.category?.name ?? '—'
          const categoryKind = task.expand?.category
            ? categoryKindLabels[task.expand.category.kind]
            : null
          const interval = describeInterval(task.interval_days)
          const statusInfo = statusMap.get(task.id)
          const todayLogId = getTodayLogId(task.id, logs)

          return (
            <li key={task.id} className="task-item today-item">
              <div className="task-main">
                <div className="task-headline">
                  <h3>{task.name}</h3>
                  <span className="points-pill">{task.points} pkt</span>
                  {statusInfo ? (
                    <span
                      className={`status-pill status-${statusInfo.status}`}
                      aria-label={`Status: ${statusInfo.label}`}
                    >
                      {statusInfo.label}
                    </span>
                  ) : null}
                </div>
                <ul className="task-meta">
                  <li>{roomName}</li>
                  <li aria-hidden="true">·</li>
                  <li>
                    {categoryName}
                    {categoryKind ? <span className="task-kind"> · {categoryKind}</span> : null}
                  </li>
                  <li aria-hidden="true">·</li>
                  <li>{interval}</li>
                  <li aria-hidden="true">·</li>
                  <li>{statusInfo ? describeLastDone(statusInfo) : 'brak historii'}</li>
                </ul>
              </div>
              <div className="task-actions">
                <CompleteButton
                  task={task}
                  done={Boolean(todayLogId)}
                  pending={complete.pendingId === task.id}
                  undoPending={complete.undoPendingId === todayLogId}
                  onDone={complete.complete}
                  onUndo={handleUndo}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
