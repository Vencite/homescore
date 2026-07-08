import { useEffect, useMemo, useState } from 'react'
import { Check, Zap } from 'lucide-react'
import { format } from 'date-fns'
import {
  categoryKindLabels,
  describeInterval,
  useTasks,
  type Task,
} from '../lib/tasks'
import { useCreateTaskLog, useTaskLogs } from '../lib/taskLogs'
import {
  buildTaskStatusMap,
  describeLastDone,
  sortTasksByUrgency,
} from '../lib/taskStatus'

type QuickPointsViewProps = {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

export function QuickPointsView({ householdId, userId }: QuickPointsViewProps) {
  const tasksQuery = useTasks(householdId, false)
  const logsQuery = useTaskLogs(householdId, {})
  const createLogMutation = useCreateTaskLog()
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [pendingId, setPendingId] = useState<string | null>(null)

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
      <ul className="task-list" aria-label="Szybkie zadania">
        {sortedTasks.map((task) => {
          const roomName = task.expand?.room?.name ?? '—'
          const categoryName = task.expand?.category?.name ?? '—'
          const categoryKind = task.expand?.category
            ? categoryKindLabels[task.expand.category.kind]
            : null
          const interval = describeInterval(task.interval_days)
          const isPending = pendingId === task.id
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
                  <li>{interval}</li>
                  <li aria-hidden="true">·</li>
                  <li>{statusInfo ? describeLastDone(statusInfo) : 'brak historii'}</li>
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
        })}
      </ul>
    </div>
  )
}
