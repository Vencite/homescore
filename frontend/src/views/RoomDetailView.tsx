import { useMemo } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useTasks, taskTypeLabels } from '../lib/tasks'
import { useTaskLogs, type TaskLog } from '../lib/taskLogs'
import { useCompleteTask } from '../lib/useCompleteTask'
import {
  buildTaskStatusMap,
  describeLastDone,
  getTodayLogId,
  TASK_STATUS_LABELS,
} from '../lib/taskStatus'
import { getRoomStatus, ROOM_STATUS_LABELS, describeRoomActivity } from '../lib/roomStatus'
import { formatPoints } from '../lib/weekScore'
import { groupTasksByRoom } from '../lib/taskGrouping'
import type { Task } from '../lib/tasks'
import { TaskListRow } from '../components/TaskListRow'

interface RoomDetailViewProps {
  householdId: string
  userId: string
  roomId: string
  isDesktop: boolean
  onNavigate: (path: string) => void
}

const EMPTY_TASKS: Task[] = []
const EMPTY_LOGS: TaskLog[] = []

export function RoomDetailView({
  householdId,
  userId,
  roomId,
  onNavigate,
}: RoomDetailViewProps) {
  const tasksQuery = useTasks(householdId)
  const logsQuery = useTaskLogs(householdId, {})
  const complete = useCompleteTask(householdId, userId)

  const tasks = tasksQuery.data ?? EMPTY_TASKS
  const logs = logsQuery.data ?? EMPTY_LOGS
  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logs), [tasks, logs])
  const status = useMemo(
    () => getRoomStatus(roomId, tasks, statusMap, logs),
    [roomId, tasks, statusMap, logs],
  )
  const room = useMemo(() => tasks.find((t) => t.room === roomId)?.expand?.room ?? null, [tasks, roomId])
  const roomTasks = useMemo(
    () => tasks.filter((t) => t.room === roomId && t.is_active !== false && !t.archived_at),
    [tasks, roomId],
  )
  const roomLogs = useMemo(
    () => logs.filter((l) => l.expand?.task?.room === roomId).slice(0, 10),
    [logs, roomId],
  )
  const roomGroup = useMemo(
    () => groupTasksByRoom(roomTasks, logs).find((group) => group.roomId === roomId) ?? null,
    [roomTasks, logs, roomId],
  )

  const handleUndo = (task: Task) => {
    const logId = getTodayLogId(task.id, logs)
    if (logId) void complete.undo(logId, task.name)
  }

  if (tasksQuery.isLoading || logsQuery.isLoading) return <p className="catalog-status">Ładowanie…</p>
  if (!room) {
    return (
      <article className="info-card">
        <h3>Nie znaleziono pomieszczenia</h3>
        <button className="text-button" type="button" onClick={() => onNavigate('/pomieszczenia')}>
          ← Wróć do pomieszczeń
        </button>
      </article>
    )
  }

  return (
    <div className="room-detail-view">
      {complete.successMsg ? <div className="success-toast" role="status">{complete.successMsg}</div> : null}
      {complete.errorMsg ? <div className="form-error" role="alert">{complete.errorMsg}</div> : null}

      <button
        type="button"
        className="text-button"
        onClick={() => onNavigate('/pomieszczenia')}
      >
        <ArrowLeft size={16} aria-hidden="true" /> Pomieszczenia
      </button>

      <header className="room-detail-head">
        <h1>{room.name}</h1>
        <span className={`room-pill room-status-${status.status}`}>
          {ROOM_STATUS_LABELS[status.status]}
        </span>
      </header>
      <ul className="task-meta">
        <li>{formatPoints(status.activePoints)} pkt do zdobycia</li>
        <li aria-hidden="true">·</li>
        <li>{status.overdue + status.veryOverdue} zaległych</li>
        <li aria-hidden="true">·</li>
        <li>{describeRoomActivity(status.daysSinceActivity)}</li>
      </ul>

      <section className="room-detail-group" aria-label="Zadania w pomieszczeniu">
        <div className="task-subgroup">
          <h3 className="section-label">Do zrobienia</h3>
          {roomGroup?.todo.length ? (
            <ul className="task-list">
              {roomGroup.todo.map((task) => {
                const info = statusMap.get(task.id)

                return (
                  <TaskListRow
                    key={task.id}
                    task={task}
                    done={false}
                    pending={complete.pendingId === task.id}
                    undoPending={false}
                    onDone={complete.complete}
                    onUndo={handleUndo}
                    meta={
                      <>
                        {info ? (
                          <span className={`status-pill status-${info.status}`}>
                            {TASK_STATUS_LABELS[info.status]}
                          </span>
                        ) : null}
                        <ul className="task-meta">
                          <li>{taskTypeLabels[task.task_type]}</li>
                          {info ? <li aria-hidden="true">·</li> : null}
                          {info ? <li>{describeLastDone(info)}</li> : null}
                        </ul>
                      </>
                    }
                  />
                )
              })}
            </ul>
          ) : (
            <p className="catalog-status">Nic do zrobienia.</p>
          )}
        </div>

        <div className="task-subgroup">
          <h3 className="section-label">Zrobione</h3>
          {roomGroup?.done.length ? (
            <ul className="task-list">
              {roomGroup.done.map((task) => {
                const info = statusMap.get(task.id)

                return (
                  <TaskListRow
                    key={task.id}
                    task={task}
                    done
                    pending={false}
                    undoPending={complete.undoPendingId === task.todayLogId}
                    onDone={complete.complete}
                    onUndo={handleUndo}
                    meta={
                      <>
                        {info ? (
                          <span className={`status-pill status-${info.status}`}>
                            {TASK_STATUS_LABELS[info.status]}
                          </span>
                        ) : null}
                        <ul className="task-meta">
                          <li>{taskTypeLabels[task.task_type]}</li>
                          {info ? <li aria-hidden="true">·</li> : null}
                          {info ? <li>{describeLastDone(info)}</li> : null}
                        </ul>
                      </>
                    }
                  />
                )
              })}
            </ul>
          ) : (
            <p className="catalog-status">Jeszcze nic dziś nie odznaczono.</p>
          )}
        </div>
      </section>

      <section className="room-detail-group" aria-label="Ostatnie wykonania">
        <h2 className="section-label">Ostatnie wykonania</h2>
        {roomLogs.length === 0 ? (
          <p className="widget-empty">Brak wykonań w tym pomieszczeniu.</p>
        ) : (
          <ul className="history-list">
            {roomLogs.map((log) => (
              <li key={log.id} className="history-entry">
                <div className="history-entry-main">
                  <div className="history-entry-headline">
                    <h3>{log.task_name_snapshot}</h3>
                    <span className="points-pill">{formatPoints(log.points_snapshot)} pkt</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
