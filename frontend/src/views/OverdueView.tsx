import { useEffect, useMemo, useState } from 'react'
import { Check, Clock3 } from 'lucide-react'
import { format } from 'date-fns'
import {
  categoryKindLabels,
  describeInterval,
  taskTypeLabels,
  useTasks,
  type Task,
} from '../lib/tasks'
import { useCreateTaskLog, useTaskLogs } from '../lib/taskLogs'
import {
  buildTaskStatusMap,
  describeLastDone,
  sortTasksByUrgency,
  type TaskStatus,
} from '../lib/taskStatus'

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
  const createLogMutation = useCreateTaskLog()
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    if (!successMsg) return
    const timer = window.setTimeout(() => setSuccessMsg(''), 3500)
    return () => window.clearTimeout(timer)
  }, [successMsg])

  useEffect(() => {
    if (!errorMsg) return
    const timer = window.setTimeout(() => setErrorMsg(''), 3500)
    return () => window.clearTimeout(timer)
  }, [errorMsg])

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

  const handleComplete = async (task: Task) => {
    setPendingId(task.id)
    setErrorMsg('')
    try {
      await createLogMutation.mutateAsync({
        household: householdId,
        task: task.id,
        user: userId,
        completed_at: `${format(new Date(), 'yyyy-MM-dd')}T00:00:00.000Z`,
        points_snapshot: task.points,
        task_name_snapshot: task.name,
      })
      setSuccessMsg(`Odznaczono: ${task.name}`)
    } catch {
      setErrorMsg('Nie udało się zapisać wykonania. Spróbuj ponownie.')
    } finally {
      setPendingId(null)
    }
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
    const isPending = pendingId === task.id
    const statusInfo = statusMap.get(task.id)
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
          <button
            className="primary-button today-done"
            type="button"
            onClick={() => handleComplete(task)}
            disabled={isPending}
            aria-label={`Odznacz: ${task.name}`}
          >
            <Check aria-hidden="true" />
            <span>{isPending ? 'Zapisywanie…' : 'Zrobione'}</span>
          </button>
        </div>
      </li>
    )
  }

  return (
    <div className="overdue-view">
      {successMsg ? (
        <p className="success-toast" role="status">
          {successMsg}
        </p>
      ) : null}
      {errorMsg ? (
        <p className="form-error" role="alert">
          {errorMsg}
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
