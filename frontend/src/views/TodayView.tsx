import { useMemo } from 'react'
import { ListChecks } from 'lucide-react'
import {
  categoryKindLabels,
  describeInterval,
  taskTypeLabels,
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

type TodayViewProps = {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

export function TodayView({ householdId, userId, onNavigate }: TodayViewProps) {
  const tasksQuery = useTasks(householdId, false)
  // Etap 8: pelna historia gospodarstwa (bez filtru tygodnia) - statusy z najnowszego completed_at.
  const logsQuery = useTaskLogs(householdId, {})
  const complete = useCompleteTask(householdId, userId)

  const tasks = tasksQuery.data ?? []
  const logs = logsQuery.data ?? []
  const statusMap = useMemo(
    () => buildTaskStatusMap(tasks, logs),
    [tasks, logs]
  )

  const sortedTasks = useMemo(() => {
    return sortTasksByUrgency(tasks, statusMap)
  }, [tasks, statusMap])

  const handleUndo = (task: Task) => {
    const logId = getTodayLogId(task.id, logs)
    if (logId) void complete.undo(logId, task.name)
  }

  return (
    <div className="today-view">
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

      {tasksQuery.isLoading ? (
        <p className="catalog-status">Ładowanie zadań…</p>
      ) : tasksQuery.isError ? (
        <p className="form-error">Nie udało się pobrać zadań.</p>
      ) : sortedTasks.length === 0 ? (
        <article className="info-card today-empty">
          <ListChecks aria-hidden="true" />
          <h3>Nie masz jeszcze aktywnych zadań</h3>
          <p>Dodaj zadania w katalogu, żeby pojawiły się do odhaczenia.</p>
          <button
            className="text-button"
            type="button"
            onClick={() => onNavigate('/ustawienia/zadania')}
          >
            Otwórz katalog zadań →
          </button>
        </article>
      ) : (
        <ul className="task-list" aria-label="Aktywne zadania">
          {sortedTasks.map((task) => {
            const typeName = taskTypeLabels[task.task_type]
            const roomName = task.expand?.room?.name ?? '—'
            const categoryName = task.expand?.category?.name ?? '—'
            const categoryKind = task.expand?.category
              ? categoryKindLabels[task.expand.category.kind]
              : null
            const interval = describeInterval(task.interval_days)
            const statusInfo = statusMap.get(task.id)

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
                    <li>{typeName}</li>
                    <li aria-hidden="true">·</li>
                    <li>{interval}</li>
                    <li aria-hidden="true">·</li>
                    <li>{statusInfo ? describeLastDone(statusInfo) : 'brak historii'}</li>
                  </ul>
                </div>
                <div className="task-actions">
                  <CompleteButton
                    task={task}
                    done={Boolean(getTodayLogId(task.id, logs))}
                    pending={complete.pendingId === task.id}
                    undoPending={complete.undoPendingId === getTodayLogId(task.id, logs)}
                    onDone={complete.complete}
                    onUndo={handleUndo}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
