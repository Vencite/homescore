import { formatPoints } from '../lib/weekScore'
import type { RoomRecommendationSummary } from '../lib/recommendations'

interface RoomsDashboardSectionProps {
  summaries: RoomRecommendationSummary[]
}

export function RoomsDashboardSection({ summaries }: RoomsDashboardSectionProps) {
  if (summaries.length === 0) return null

  return (
    <section className="rooms-dashboard">
      <h2 className="section-label">Pomieszczenia</h2>
      <ul className="rooms-dashboard-list">
        {summaries.map((s) => (
          <li key={s.room?.id ?? 'no-room'} className="rooms-dashboard-item">
            <div className="rooms-dashboard-head">
              <span className="rooms-dashboard-name">{s.room?.name ?? 'Bez pomieszczenia'}</span>
              <span className="rooms-dashboard-count">{s.activeTasks} zadań</span>
            </div>
            <div className="rooms-dashboard-pills">
              {s.veryOverdue > 0 ? (
                <span className="room-pill room-pill--overdue">{s.veryOverdue} zaległe</span>
              ) : null}
              {s.noHistory > 0 ? (
                <span className="room-pill room-pill--new">{s.noHistory} nowe</span>
              ) : null}
              {s.quick > 0 ? (
                <span className="room-pill room-pill--quick">{s.quick} szybkie</span>
              ) : null}
            </div>
            {s.topRecommendation ? (
              <p className="rooms-dashboard-top">
                Top: {s.topRecommendation.task.name} · {formatPoints(s.topRecommendation.task.points)}{' '}
                pkt
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
