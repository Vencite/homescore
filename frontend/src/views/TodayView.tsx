import { useEffect, useMemo, useState } from 'react'
import { Check, ListChecks } from 'lucide-react'
import { format } from 'date-fns'
import {
  categoryKindLabels,
  describeInterval,
  taskTypeLabels,
  useTasks,
  type Task,
} from '../lib/tasks'
import { useCreateTaskLog } from '../lib/taskLogs'

type TodayViewProps = {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

export function TodayView({ householdId, userId, onNavigate }: TodayViewProps) {
  const tasksQuery = useTasks(householdId, false)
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

  const tasks = tasksQuery.data ?? []

  const sortedTasks = useMemo(() => {
    return [...tasks].sort((a, b) => {
      const pa = a.priority ?? 0
      const pb = b.priority ?? 0
      if (pa !== pb) return pb - pa
      return a.name.localeCompare(b.name, 'pl')
    })
  }, [tasks])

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

  return (
    <div className="today-view">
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
            const isPending = pendingId === task.id

            return (
              <li key={task.id} className="task-item today-item">
                <div className="task-main">
                  <div className="task-headline">
                    <h3>{task.name}</h3>
                    <span className="points-pill">{task.points} pkt</span>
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
      )}
    </div>
  )
}
