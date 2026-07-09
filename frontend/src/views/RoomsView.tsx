import { useMemo } from 'react'
import { DoorOpen } from 'lucide-react'
import { useTasks, type Room } from '../lib/tasks'
import { useTaskLogs } from '../lib/taskLogs'
import { useCompleteTask } from '../lib/useCompleteTask'
import { buildTaskStatusMap, getTodayLogId } from '../lib/taskStatus'
import {
  getRecommendedTasks,
  buildRoomBacklog,
  type RecommendationMode,
} from '../lib/recommendations'
import {
  getRoomStatusSummary,
  describeRoomActivity,
  ROOM_STATUS_LABELS,
} from '../lib/roomStatus'
import { formatPoints, getWeekDateRange, filterLogsThisWeek, sumPoints } from '../lib/weekScore'
import { TaskSearchBox } from '../components/TaskSearchBox'

interface RoomsViewProps {
  householdId: string
  userId: string
  isDesktop: boolean
  onNavigate: (path: string) => void
}

export function RoomsView({ householdId, userId, onNavigate }: RoomsViewProps) {
  const tasksQuery = useTasks(householdId)
  const logsQuery = useTaskLogs(householdId, {})
  const complete = useCompleteTask(householdId, userId)

  const tasks = tasksQuery.data ?? []
  const logs = logsQuery.data ?? []
  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logs), [tasks, logs])
  const roomBacklog = useMemo(() => buildRoomBacklog(tasks, statusMap), [tasks, statusMap])
  const rooms = useMemo(() => {
    const seen = new Map<string, Room>()
    for (const t of tasks) {
      const r = t.expand?.room
      if (r && !seen.has(r.id)) seen.set(r.id, r)
    }
    return Array.from(seen.values())
  }, [tasks])

  const summaries = useMemo(
    () => getRoomStatusSummary(rooms, tasks, statusMap, logs),
    [rooms, tasks, statusMap, logs],
  )

  const weekRange = useMemo(() => getWeekDateRange(), [])
  const currentPoints = useMemo(
    () => sumPoints(filterLogsThisWeek(logs)),
    [logs],
  )
  const recommendations = useMemo(
    () =>
      getRecommendedTasks(
        tasks,
        statusMap,
        logs,
        {
          weekStart: weekRange.dateFrom,
          goalTarget: 0,
          currentPoints,
          roomBacklog,
          doneTodayTaskIds: new Set(),
        },
        'fifteen_minutes' as RecommendationMode,
        100,
      ),
    [tasks, statusMap, logs, weekRange.dateFrom, currentPoints, roomBacklog],
  )

  if (tasksQuery.isLoading || logsQuery.isLoading) {
    return <p className="catalog-status">Ładowanie pomieszczeń…</p>
  }
  if (tasksQuery.isError || logsQuery.isError) {
    return <p className="form-error">Nie udało się pobrać danych.</p>
  }

  const handleUndo = (task: { id: string; name: string }) => {
    const logId = getTodayLogId(task.id, logs)
    if (logId) void complete.undo(logId, task.name)
  }

  return (
    <div className="rooms-view">
      {complete.successMsg ? <div className="success-toast" role="status">{complete.successMsg}</div> : null}
      {complete.errorMsg ? <div className="form-error" role="alert">{complete.errorMsg}</div> : null}

      <TaskSearchBox
        householdId={householdId}
        userId={userId}
        tasks={tasks}
        rooms={rooms}
        logs={logs}
        categories={tasks
          .map((t) => t.expand?.category)
          .filter((c, i, arr): c is NonNullable<typeof c> =>
            Boolean(c) && arr.findIndex((x) => x?.id === c!.id) === i,
          )}
        pendingId={complete.pendingId}
        undoPendingId={complete.undoPendingId}
        onComplete={complete.complete}
        onUndo={handleUndo}
        onNavigate={onNavigate}
      />

      {summaries.length === 0 ? (
        <article className="info-card">
          <DoorOpen aria-hidden="true" />
          <h3>Brak pomieszczeń</h3>
          <p>Dodaj pomieszczenia w Ustawienia → Pomieszczenia.</p>
          <button className="text-button" type="button" onClick={() => onNavigate('/ustawienia/pomieszczenia')}>
            Zarządzaj pomieszczeniami →
          </button>
        </article>
      ) : (
        <ul className="rooms-list" aria-label="Pomieszczenia">
          {summaries.map((s) => {
            const roomName = rooms.find((r) => r.id === s.roomId)?.name ?? '—'
            const topRec = recommendations.find((r) => r.room?.id === s.roomId)
            return (
              <li key={s.roomId} className="rooms-list-item">
                <button
                  type="button"
                  className="rooms-list-button"
                  onClick={() => onNavigate(`/pomieszczenia/${s.roomId}`)}
                >
                  <div className="rooms-list-head">
                    <span className="rooms-list-name">{roomName}</span>
                    <span className={`room-pill room-status-${s.status}`}>
                      {ROOM_STATUS_LABELS[s.status]}
                    </span>
                  </div>
                  <ul className="task-meta">
                    <li>{s.activeTasks} aktywnych</li>
                    <li aria-hidden="true">·</li>
                    <li>{s.overdue + s.veryOverdue} zaległych</li>
                    <li aria-hidden="true">·</li>
                    <li>{s.quick} szybkich</li>
                    <li aria-hidden="true">·</li>
                    <li>{s.big} dużych</li>
                    <li aria-hidden="true">·</li>
                    <li>{describeRoomActivity(s.daysSinceActivity)}</li>
                  </ul>
                  {topRec ? (
                    <p className="rooms-list-top">
                      Najlepsze teraz: {topRec.task.name} · {formatPoints(topRec.task.points)} pkt
                    </p>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
