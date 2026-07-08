import { useMemo, useState } from 'react'
import { format } from 'date-fns'
import { useTasks } from '../lib/tasks'
import type { Room, Task } from '../lib/tasks'
import {
  useTaskLogs,
  useHouseholdMembers,
  useCreateTaskLog,
} from '../lib/taskLogs'
import { useWeeklyGoal } from '../lib/weeklyGoals'
import { buildTaskStatusMap } from '../lib/taskStatus'
import {
  getWeekStart,
  getWeekDateRange,
  filterLogsThisWeek,
  sumPoints,
} from '../lib/weekScore'
import {
  getRecommendedTasks,
  getRoomRecommendationSummary,
  buildRoomBacklog,
  type RecommendationMode,
} from '../lib/recommendations'
import { WeeklyPointsSummary } from '../components/WeeklyPointsSummary'
import { RecommendationModeSwitcher } from '../components/RecommendationModeSwitcher'
import { RecommendationCard } from '../components/RecommendationCard'
import { RoomsDashboardSection } from '../components/RoomsDashboardSection'

interface DashboardViewProps {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

export function DashboardView({ householdId, userId, onNavigate }: DashboardViewProps) {
  const [mode, setMode] = useState<RecommendationMode>('fifteen_minutes')
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const weekStart = useMemo(() => getWeekStart(new Date()), [])
  const weekRange = useMemo(() => getWeekDateRange(weekStart), [weekStart])

  const tasksQuery = useTasks(householdId)
  const logsQuery = useTaskLogs(householdId, {})
  const membersQuery = useHouseholdMembers(householdId)
  const goalQuery = useWeeklyGoal(householdId, weekRange.dateFrom)
  const createLog = useCreateTaskLog()

  const tasks = tasksQuery.data ?? []
  const logs = logsQuery.data ?? []
  const members = membersQuery.data ?? []
  const goal = goalQuery.data

  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logs), [tasks, logs])
  const logsThisWeek = useMemo(() => filterLogsThisWeek(logs, weekStart), [logs, weekStart])
  const currentPoints = useMemo(() => sumPoints(logsThisWeek), [logsThisWeek])

  const rooms = useMemo(() => {
    const seen = new Map<string, Room>()
    for (const t of tasks) {
      const r = t.expand?.room
      if (r && !seen.has(r.id)) seen.set(r.id, r)
    }
    return Array.from(seen.values())
  }, [tasks])

  const roomBacklog = useMemo(() => buildRoomBacklog(tasks, statusMap), [tasks, statusMap])

  const doneTodayTaskIds = useMemo(() => {
    const today = format(new Date(), 'yyyy-MM-dd')
    const ids = new Set<string>()
    for (const l of logs) {
      if (l.completed_at?.startsWith(today)) ids.add(l.task)
    }
    return ids
  }, [logs])

  const recommendations = useMemo(
    () =>
      getRecommendedTasks(tasks, statusMap, logs, {
        weekStart: weekRange.dateFrom,
        goalTarget: goal?.target_points ?? 0,
        currentPoints,
        roomBacklog,
        doneTodayTaskIds,
      }, mode),
    [tasks, statusMap, logs, weekRange.dateFrom, goal, currentPoints, roomBacklog, doneTodayTaskIds, mode],
  )

  const roomSummaries = useMemo(
    () => getRoomRecommendationSummary(tasks, statusMap, recommendations, rooms),
    [tasks, statusMap, recommendations, rooms],
  )

  const isLoading = tasksQuery.isLoading || logsQuery.isLoading
  const isError = tasksQuery.isError || logsQuery.isError

  async function handleComplete(task: Task) {
    setError(null)
    try {
      const completed_at = `${format(new Date(), 'yyyy-MM-dd')}T00:00:00.000Z`
      await createLog.mutateAsync({
        household: householdId,
        task: task.id,
        user: userId,
        completed_at,
        points_snapshot: task.points,
        task_name_snapshot: task.name,
      })
      setSuccess(`Zapisano: ${task.name}`)
      setTimeout(() => setSuccess(null), 3000)
    } catch {
      setError('Nie udało się zapisać. Spróbuj ponownie.')
    }
  }

  if (isLoading) {
    return <div className="catalog-status">Wczytywanie…</div>
  }
  if (isError) {
    return <div className="catalog-status">Nie udało się wczytać danych.</div>
  }

  return (
    <div className="dashboard-view">
      {success ? <div className="success-toast" role="status">{success}</div> : null}
      {error ? <div className="form-error" role="alert">{error}</div> : null}

      <h1>Co zrobić teraz?</h1>
      <p className="dashboard-intro">
        Oto co polecamy na teraz. Wybierz tryb, żeby dopasować sugestie.
      </p>

      <WeeklyPointsSummary
        goal={goal ?? undefined}
        members={members}
        logsThisWeek={logsThisWeek}
        userId={userId}
        onNavigate={onNavigate}
      />

      <RecommendationModeSwitcher value={mode} onChange={setMode} />

      {recommendations.length === 0 ? (
        <div className="info-card">
          <p>Brak zadań do zrobienia w tym trybie. Spróbuj innego trybu albo zajrzyj do katalogu.</p>
          <button type="button" className="text-button" onClick={() => onNavigate('/katalog')}>
            Przeglądaj zadania →
          </button>
        </div>
      ) : (
        <ul className="task-list rec-list">
          {recommendations.map((rec) => (
            <RecommendationCard
              key={rec.task.id}
              recommendation={rec}
              onComplete={handleComplete}
              isCompleting={createLog.isPending}
            />
          ))}
        </ul>
      )}

      <RoomsDashboardSection summaries={roomSummaries} />

      <div className="dashboard-quick">
        <button type="button" className="text-button" onClick={() => onNavigate('/katalog')}>
          Katalog zadań →
        </button>
        <button type="button" className="text-button" onClick={() => onNavigate('/zalegle')}>
          Zaległe →
        </button>
        <button type="button" className="text-button" onClick={() => onNavigate('/szybkie-punkty')}>
          Szybkie punkty →
        </button>
      </div>

      <button
        type="button"
        className="text-button dashboard-week-link"
        onClick={() => onNavigate('/tydzien')}
      >
        Tydzień →
      </button>

      <div style={{ height: 'var(--space-xxl)' }} aria-hidden="true" />
    </div>
  )
}
