import { useMemo } from 'react'
import { Zap } from 'lucide-react'
import {
  categoryKindLabels,
  describeInterval,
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

type QuickPointsViewProps = {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

const EMPTY_TASKS: Task[] = []
const EMPTY_LOGS: TaskLog[] = []

export function QuickPointsView({ householdId, userId }: QuickPointsViewProps) {
  const tasksQuery = useTasks(householdId, false)
  const logsQuery = useTaskLogs(householdId, {})
  const complete = useCompleteTask(householdId, userId)

  const allTasks = tasksQuery.data ?? EMPTY_TASKS
  const logs = logsQuery.data ?? EMPTY_LOGS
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
  const groupedTasks = useMemo(
    () => groupTasksByRoom(sortedTasks, logs),
    [sortedTasks, logs],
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

  if (groupedTasks.length === 0) {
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
      <div className="task-list" aria-label="Szybkie zadania">
        {groupedTasks.map((group) => (
          <TaskRoomGroup
            key={group.roomId}
            group={group}
            renderTask={(task: GroupedTask) => {
              const categoryName = task.expand?.category?.name ?? '—'
              const categoryKind = task.expand?.category
                ? categoryKindLabels[task.expand.category.kind]
                : null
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
                        <li>{describeInterval(task.interval_days)}</li>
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
    </div>
  )
}
