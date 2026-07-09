import { useMemo } from 'react'
import { getWeekDateRange, filterLogsThisWeek, sumPoints, goalProgress } from '../lib/weekScore'
import { useTasks } from '../lib/tasks'
import type { Room } from '../lib/tasks'
import { useTaskLogs } from '../lib/taskLogs'
import { useWeeklyGoal } from '../lib/weeklyGoals'
import { useCompleteTask } from '../lib/useCompleteTask'
import { buildTaskStatusMap, getTodayLogId } from '../lib/taskStatus'
import {
  getRecommendedTasks,
  buildRoomBacklog,
  type RecommendationMode,
} from '../lib/recommendations'
import {
  getRoomStatusSummary,
  countRoomStatuses,
} from '../lib/roomStatus'
import { DashboardGrid } from '../components/dashboard/DashboardGrid'
import { RecommendationsWidget } from '../components/dashboard/RecommendationsWidget'
import { QuickPointsWidget } from '../components/dashboard/QuickPointsWidget'
import { OverdueWidget } from '../components/dashboard/OverdueWidget'
import { WeeklyGoalWidget } from '../components/dashboard/WeeklyGoalWidget'
import { RoomsSummaryWidget } from '../components/dashboard/RoomsSummaryWidget'
import { RecentActivityWidget } from '../components/dashboard/RecentActivityWidget'
import { RoomExpandableCard } from '../components/dashboard/RoomExpandableCard'
import { TaskSearchBox } from '../components/TaskSearchBox'

interface DashboardViewProps {
  householdId: string
  userId: string
  onNavigate: (path: string) => void
}

export function DashboardView({ householdId, userId, onNavigate }: DashboardViewProps) {
  const weekRange = useMemo(() => getWeekDateRange(), [])
  const tasksQuery = useTasks(householdId)
  const logsQuery = useTaskLogs(householdId, {})
  const goalQuery = useWeeklyGoal(householdId, weekRange.dateFrom)
  const complete = useCompleteTask(householdId, userId)

  const tasks = tasksQuery.data ?? []
  const logs = logsQuery.data ?? []
  const goal = goalQuery.data

  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logs), [tasks, logs])
  const roomBacklog = useMemo(() => buildRoomBacklog(tasks, statusMap), [tasks, statusMap])
  const logsThisWeek = useMemo(() => filterLogsThisWeek(logs), [logs])
  const currentPoints = useMemo(() => sumPoints(logsThisWeek), [logsThisWeek])
  const progress = useMemo(
    () => goalProgress(currentPoints, goal?.target_points ?? 0),
    [currentPoints, goal?.target_points],
  )

  const rooms = useMemo(() => {
    const seen = new Map<string, Room>()
    for (const t of tasks) {
      const r = t.expand?.room
      if (r && !seen.has(r.id)) seen.set(r.id, r)
    }
    return Array.from(seen.values())
  }, [tasks])

  const roomStatuses = useMemo(
    () => getRoomStatusSummary(rooms, tasks, statusMap, logs),
    [rooms, tasks, statusMap, logs],
  )
  const roomCounts = useMemo(() => countRoomStatuses(roomStatuses), [roomStatuses])
  const roomNameById = useMemo(() => {
    const m: Record<string, string> = {}
    for (const r of rooms) m[r.id] = r.name
    return m
  }, [rooms])

  const todayDoneIds = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    const ids = new Set<string>()
    for (const l of logs) if (l.completed_at?.startsWith(today)) ids.add(l.task)
    return ids
  }, [logs])

  const recContext = useMemo(
    () => ({
      weekStart: weekRange.dateFrom,
      goalTarget: goal?.target_points ?? 0,
      currentPoints,
      roomBacklog,
      doneTodayTaskIds: todayDoneIds,
    }),
    [weekRange.dateFrom, goal?.target_points, currentPoints, roomBacklog, todayDoneIds],
  )

  const recommendations = useMemo(
    () => getRecommendedTasks(tasks, statusMap, logs, recContext, 'fifteen_minutes' as RecommendationMode, 50),
    [tasks, statusMap, logs, recContext],
  )
  const overdueCount = useMemo(
    () =>
      tasks.filter((t) => {
        const s = statusMap.get(t.id)?.status
        return s === 'overdue' || s === 'very_overdue'
      }).length,
    [tasks, statusMap],
  )

  const isLoading = tasksQuery.isLoading || logsQuery.isLoading
  const isError = tasksQuery.isError || logsQuery.isError

  const handleUndo = (task: { id: string; name: string }) => {
    const logId = getTodayLogId(task.id, logs)
    if (logId) void complete.undo(logId, task.name)
  }

  if (isLoading) return <div className="catalog-status">Wczytywanie…</div>
  if (isError) return <div className="catalog-status">Nie udało się wczytać danych.</div>

  return (
    <div className="dashboard-view">
      {complete.successMsg ? (
        <div className="success-toast" role="status">{complete.successMsg}</div>
      ) : null}
      {complete.errorMsg ? (
        <div className="form-error" role="alert">{complete.errorMsg}</div>
      ) : null}

      <header className="dashboard-header">
        <h1>Start</h1>
        <p className="dashboard-intro">Szybki przegląd domu i zadań.</p>
      </header>

      <TaskSearchBox
        householdId={householdId}
        userId={userId}
        tasks={tasks}
        rooms={rooms}
        categories={tasks
          .map((t) => t.expand?.category)
          .filter((c, i, arr): c is NonNullable<typeof c> =>
            Boolean(c) && arr.findIndex((x) => x?.id === c!.id) === i,
          )}
        logs={logs}
        pendingId={complete.pendingId}
        undoPendingId={complete.undoPendingId}
        onComplete={complete.complete}
        onUndo={handleUndo}
        onNavigate={onNavigate}
      />

      <DashboardGrid>
        <RecommendationsWidget
          recommendations={recommendations}
          pendingId={complete.pendingId}
          undoPendingId={complete.undoPendingId}
          logs={logs}
          onComplete={complete.complete}
          onUndo={handleUndo}
          onMore={() => onNavigate('/dzisiaj')}
        />
        <QuickPointsWidget
          tasks={tasks}
          pendingId={complete.pendingId}
          undoPendingId={complete.undoPendingId}
          logs={logs}
          onComplete={complete.complete}
          onUndo={handleUndo}
          onMore={() => onNavigate('/szybkie-punkty')}
        />
        <OverdueWidget
          overdueCount={overdueCount}
          overdueRecommendations={recommendations}
          pendingId={complete.pendingId}
          undoPendingId={complete.undoPendingId}
          logs={logs}
          onComplete={complete.complete}
          onUndo={handleUndo}
          onMore={() => onNavigate('/zalegle')}
        />
        <WeeklyGoalWidget
          progress={progress}
          hasGoal={Boolean(goal)}
          onSetGoal={() => onNavigate('/tydzien')}
          onMore={() => onNavigate('/tydzien')}
        />
        <RoomsSummaryWidget
          counts={roomCounts}
          topRooms={roomStatuses}
          roomNameById={roomNameById}
          onMore={() => onNavigate('/pomieszczenia')}
        />
        <RecentActivityWidget logs={logs} onMore={() => onNavigate('/historia')} />
      </DashboardGrid>

      <section className="dashboard-rooms" aria-label="Pomieszczenia">
        <h2 className="section-label">Pomieszczenia</h2>
        <div className="rooms-expandable-list">
          {roomStatuses.length === 0 ? (
            <p className="widget-empty">Brak pomieszczeń.</p>
          ) : (
            roomStatuses.map((rs) => {
              const roomTasks = tasks.filter(
                (t) => t.is_active !== false && !t.archived_at && t.room === rs.roomId,
              )
              return (
                <RoomExpandableCard
                  key={rs.roomId}
                  statusInfo={rs}
                  roomName={roomNameById[rs.roomId] ?? '—'}
                  bestNow={recommendations.filter((r) => r.room?.id === rs.roomId).slice(0, 3)}
                  quick={roomTasks.filter((t) => t.task_type === 'quick')}
                  overdue={recommendations
                    .filter(
                      (r) =>
                        r.room?.id === rs.roomId &&
                        (r.status === 'overdue' || r.status === 'very_overdue'),
                    )
                    .slice(0, 3)}
                  pendingId={complete.pendingId}
                  undoPendingId={complete.undoPendingId}
                  logs={logs}
                  onComplete={complete.complete}
                  onUndo={handleUndo}
                  onOpenRoom={(id) => onNavigate(`/pomieszczenia/${id}`)}
                />
              )
            })
          )}
        </div>
      </section>

      <div style={{ height: 'var(--space-xxl, 48px)' }} aria-hidden="true" />
    </div>
  )
}
