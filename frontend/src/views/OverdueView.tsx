import { useMemo, useState } from 'react'
import { Clock3 } from 'lucide-react'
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
  type TaskStatus,
} from '../lib/taskStatus'
import { CompleteButton } from '../components/CompleteButton'

type OverdueViewProps = {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

const OVERDUE_STATUSES: TaskStatus[] = [
  'very_overdue',
  'overdue',
  'should_do',
  'no_history',
]
const SOON_STATUSES: TaskStatus[] = ['soon']
const OK_STATUSES: TaskStatus[] = ['ok']

export function OverdueView({ householdId, userId }: OverdueViewProps) {
  const tasksQuery = useTasks(householdId, false)
  const logsQuery = useTaskLogs(householdId, {})
  const complete = useCompleteTask(householdId, userId)
  const [showAll, setShowAll] = useState(false)

  const tasks = (tasksQuery.data ?? []).filter(
    (t) => t.cadence_type !== 'on_demand'
  )
  const logs = logsQuery.data ?? []
  const statusMap = useMemo(
    () => buildTaskStatusMap(tasks, logs),
    [tasks, logs]
  )

  const { overdue, soon, ok } = useMemo(() => {
    const pickBy = (statuses: TaskStatus[]) =>
      sortTasksByUrgency(
        tasks.filter((t) => {
          const s = statusMap.get(t.id)?.status
          return s ? statuses.includes(s) : false
        }),
        statusMap
      )
    return {
      overdue: pickBy(OVERDUE_STATUSES),
      soon: pickBy(SOON_STATUSES),
      ok: pickBy(OK_STATUSES),
    }
  }, [tasks, statusMap])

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

  const isEmpty =
    overdue.length === 0 && soon.length === 0 && (!showAll || ok.length === 0)

  const renderTask = (task: Task) => {
    const typeName = taskTypeLabels[task.task_type]
    const roomName = task.expand?.room?.name ?? '—'
    const categoryName = task.expand?.category?.name ?? '—'
    const categoryKind = task.expand?.category
      ? categoryKindLabels[task.expand.category.kind]
      : null
    const interval = describeInterval(task.interval_days)
    const statusInfo = statusMap.get(task.id)
    const todayLogId = getTodayLogId(task.id, logs)
    const daysLabel =
      statusInfo?.daysSinceLastDone === null
        ? 'brak'
        : `${statusInfo?.daysSinceLastDone ?? 0} dni`

    return (
      <li key={task.id} className="task-item overdue-item">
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
            <li aria-hidden="true">·</li>
            <li>minęło: {daysLabel}</li>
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
  }

  return (
    <div className="overdue-view">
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

      <label className="overdue-toggle">
        <input
          type="checkbox"
          checked={showAll}
          onChange={(e) => setShowAll(e.target.checked)}
        />
        Pokaż wszystko (w tym OK)
      </label>

      {isEmpty ? (
        <article className="info-card overdue-empty">
          <Clock3 aria-hidden="true" />
          <h3>Brak zaległych zadań</h3>
          <p>Na ten moment wszystko wygląda dobrze.</p>
        </article>
      ) : (
        <>
          {overdue.length > 0 ? (
            <section className="overdue-section">
              <header className="week-section-head">
                <h2>Zaległe i wymagające uwagi</h2>
              </header>
              <ul className="task-list" aria-label="Zadania zaległe">
                {overdue.map(renderTask)}
              </ul>
            </section>
          ) : null}

          {soon.length > 0 ? (
            <section className="overdue-section">
              <header className="week-section-head">
                <h2>Zbliżające się</h2>
              </header>
              <ul className="task-list" aria-label="Zadania zbliżające się">
                {soon.map(renderTask)}
              </ul>
            </section>
          ) : null}

          {showAll && ok.length > 0 ? (
            <section className="overdue-section">
              <header className="week-section-head">
                <h2>Na bieżąco</h2>
              </header>
              <ul className="task-list" aria-label="Zadania na bieżąco">
                {ok.map(renderTask)}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  )
}
