import { useMemo } from 'react'
import { ListChecks } from 'lucide-react'
import {
  categoryKindLabels,
  describeInterval,
  taskTypeLabels,
  useTasks,
  type Task,
} from '../lib/tasks'
import { useTaskLogs, type TaskLog } from '../lib/taskLogs'
import { useCompleteTask } from '../lib/useCompleteTask'
import {
  buildTaskStatusMap,
  describeLastDone,
  getTodayLogId,
  sortTasksByUrgency,
} from '../lib/taskStatus'
import { groupTasksByRoom, type GroupedTask } from '../lib/taskGrouping'
import { TaskListRow } from '../components/TaskListRow'
import { TaskRoomGroup } from '../components/TaskRoomGroup'

type TodayViewProps = {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

const EMPTY_TASKS: Task[] = []
const EMPTY_LOGS: TaskLog[] = []

export function TodayView({ householdId, userId, onNavigate }: TodayViewProps) {
  const tasksQuery = useTasks(householdId, false)
  // Etap 8: pelna historia gospodarstwa (bez filtru tygodnia) - statusy z najnowszego completed_at.
  const logsQuery = useTaskLogs(householdId, {})
  const complete = useCompleteTask(householdId, userId)

  const tasks = tasksQuery.data ?? EMPTY_TASKS
  const logs = logsQuery.data ?? EMPTY_LOGS
  const statusMap = useMemo(
    () => buildTaskStatusMap(tasks, logs),
    [tasks, logs]
  )

  const sortedTasks = useMemo(() => {
    return sortTasksByUrgency(tasks, statusMap)
  }, [tasks, statusMap])
  const groupedTasks = useMemo(
    () => groupTasksByRoom(sortedTasks, logs),
    [sortedTasks, logs],
  )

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
      ) : groupedTasks.length === 0 ? (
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
        <div className="task-list" aria-label="Aktywne zadania">
          {groupedTasks.map((group) => (
            <TaskRoomGroup
              key={group.roomId}
              group={group}
              renderTask={(task: GroupedTask) => {
                const typeName = taskTypeLabels[task.task_type]
                const categoryName = task.expand?.category?.name ?? '—'
                const categoryKind = task.expand?.category
                  ? categoryKindLabels[task.expand.category.kind]
                  : null
                const interval = describeInterval(task.interval_days)
                const statusInfo = statusMap.get(task.id)

                return (
                  <TaskListRow
                    key={task.id}
                    task={task}
                    done={Boolean(task.todayLogId)}
                    pending={complete.pendingId === task.id}
                    undoPending={complete.undoPendingId === task.todayLogId}
                    onDone={complete.complete}
                    onUndo={handleUndo}
                    meta={
                      <>
                        {statusInfo ? (
                          <span
                            className={`status-pill status-${statusInfo.status}`}
                            aria-label={`Status: ${statusInfo.label}`}
                          >
                            {statusInfo.label}
                          </span>
                        ) : null}
                        <ul className="task-meta">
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
                      </>
                    }
                  />
                )
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
