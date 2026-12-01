import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { formatPoints } from '../../lib/weekScore'
import { getTodayLogId } from '../../lib/taskStatus'
import { ROOM_STATUS_LABELS, describeRoomActivity, type RoomStatusInfo } from '../../lib/roomStatus'
import type { Recommendation } from '../../lib/recommendations'
import type { Task } from '../../lib/tasks'
import type { TaskLog } from '../../lib/taskLogs'
import { CompleteButton } from '../CompleteButton'

interface RoomExpandableCardProps {
  statusInfo: RoomStatusInfo
  roomName: string
  bestNow: Recommendation[]
  quick: Task[]
  overdue: Recommendation[]
  pendingId: string | null
  undoPendingId: string | null
  logs: TaskLog[]
  onComplete: (task: Task) => void
  onUndo: (task: Task) => void
  onOpenRoom: (roomId: string) => void
}

export function RoomExpandableCard({
  statusInfo,
  roomName,
  bestNow,
  quick,
  overdue,
  pendingId,
  undoPendingId,
  logs,
  onComplete,
  onUndo,
  onOpenRoom,
}: RoomExpandableCardProps) {
  const [open, setOpen] = useState(false)
  const topTask = bestNow[0]?.task ?? null
  const counts = [
    statusInfo.overdue + statusInfo.veryOverdue > 0
      ? `${statusInfo.overdue + statusInfo.veryOverdue} zaległe`
      : null,
    statusInfo.quick > 0 ? `${statusInfo.quick} szybkie` : null,
    `${statusInfo.activeTasks} aktywnych`,
  ].filter(Boolean)

  return (
    <article className={`room-card room-status-${statusInfo.status}`}>
      <button
        type="button"
        className="room-card-head"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <div className="room-card-title">
          <span className="room-card-name">{roomName}</span>
          <span className={`room-pill room-status-${statusInfo.status}`}>
            {ROOM_STATUS_LABELS[statusInfo.status]}
          </span>
        </div>
        <ul className="room-card-meta">
          {counts.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
          <li aria-hidden="true">·</li>
          <li>{describeRoomActivity(statusInfo.daysSinceActivity)}</li>
        </ul>
        {topTask ? (
          <p className="room-card-top">
            Najlepsze teraz: {topTask.name} · {formatPoints(topTask.points)} pkt
          </p>
        ) : null}
        <ChevronDown
          aria-hidden="true"
          className={`room-card-chevron ${open ? 'is-open' : ''}`}
        />
      </button>

      {open ? (
        <div className="room-card-body">
          <RoomSlice
            title="Najlepsze teraz"
            items={bestNow.map((r) => ({
              id: r.task.id,
              task: r.task,
              meta: r.reasons[0] ?? null,
            }))}
            pendingId={pendingId}
            undoPendingId={undoPendingId}
            logs={logs}
            onComplete={onComplete}
            onUndo={onUndo}
          />
          <RoomSlice
            title="Szybkie"
            items={quick.slice(0, 3).map((t) => ({ id: t.id, task: t, meta: 'szybkie' }))}
            pendingId={pendingId}
            undoPendingId={undoPendingId}
            logs={logs}
            onComplete={onComplete}
            onUndo={onUndo}
          />
          <RoomSlice
            title="Zaległe"
            items={overdue.slice(0, 3).map((r) => ({
              id: r.task.id,
              task: r.task,
              meta: r.reasons[0] ?? 'zaległe',
            }))}
            pendingId={pendingId}
            undoPendingId={undoPendingId}
            logs={logs}
            onComplete={onComplete}
            onUndo={onUndo}
          />
          <button
            type="button"
            className="text-button widget-link"
            onClick={() => onOpenRoom(statusInfo.roomId)}
          >
            Pokaż wszystko →
          </button>
        </div>
      ) : null}
    </article>
  )
}

interface RoomSliceItem {
  id: string
  task: Task
  meta: string | null
}
function RoomSlice({
  title,
  items,
  pendingId,
  undoPendingId,
  logs,
  onComplete,
  onUndo,
}: {
  title: string
  items: RoomSliceItem[]
  pendingId: string | null
  undoPendingId: string | null
  logs: TaskLog[]
  onComplete: (task: Task) => void
  onUndo: (task: Task) => void
}) {
  if (items.length === 0) return null
  return (
    <div className="room-slice">
      <p className="room-slice-title">{title}</p>
      <ul className="widget-list">
        {items.map((it) => {
          const todayLogId = getTodayLogId(it.task.id, logs)
          const ownLogId = getTodayLogId(it.task.id, logs, true)
          return (
            <li key={it.id} className="widget-task-row">
              <div className="widget-task-main">
                <span className="widget-task-name">{it.task.name}</span>
                <ul className="task-meta">
                  {it.meta ? <li>{it.meta}</li> : null}
                  <li aria-hidden="true">·</li>
                  <li>{formatPoints(it.task.points)} pkt</li>
                </ul>
              </div>
              <CompleteButton
                task={it.task}
                variant="icon"
                done={Boolean(todayLogId)}
                pending={pendingId === it.task.id}
                undoPending={undoPendingId === ownLogId}
                onDone={onComplete}
                onUndo={ownLogId ? onUndo : undefined}
              />
            </li>
          )
        })}
      </ul>
    </div>
  )
}
