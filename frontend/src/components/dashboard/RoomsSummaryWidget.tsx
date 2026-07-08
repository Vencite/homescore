import { MapPinned } from 'lucide-react'
import { ROOM_STATUS_LABELS, type RoomStatusInfo } from '../../lib/roomStatus'

interface Props {
  counts: { ok: number; needsAttention: number; neglected: number }
  topRooms: RoomStatusInfo[]
  roomNameById: Record<string, string>
  onMore: () => void
}

export function RoomsSummaryWidget({ counts, topRooms, roomNameById, onMore }: Props) {
  const top = topRooms.filter((r) => r.status !== 'ok').slice(0, 3)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <MapPinned aria-hidden="true" />
        <h2>Pomieszczenia</h2>
      </header>
      <ul className="widget-room-counts">
        <li className="room-count room-count--ok">{counts.ok} OK</li>
        <li className="room-count room-count--attention">
          {counts.needsAttention} Do ogarnięcia
        </li>
        <li className="room-count room-count--neglected">
          {counts.neglected} Zaniedbane
        </li>
      </ul>
      {top.length === 0 ? (
        <p className="widget-empty">Wszystkie pomieszczenia OK.</p>
      ) : (
        <ul className="widget-list">
          {top.map((r) => (
            <li key={r.roomId} className="widget-room-row">
              <span className="widget-task-name">{roomNameById[r.roomId] ?? '—'}</span>
              <span className={`room-pill room-status-${r.status}`}>
                {ROOM_STATUS_LABELS[r.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="text-button widget-link" onClick={onMore}>
        Wszystkie pomieszczenia →
      </button>
    </section>
  )
}
