import { Clock3 } from 'lucide-react'
import type { Recommendation } from '../../lib/recommendations'
import type { Task } from '../../lib/tasks'
import type { TaskLog } from '../../lib/taskLogs'
import { WidgetTaskRow } from './WidgetTaskRow'

interface Props {
  overdueCount: number
  overdueRecommendations: Recommendation[]
  pendingId: string | null
  undoPendingId: string | null
  logs: TaskLog[]
  onComplete: (task: Task) => void
  onUndo: (task: Task) => void
  onMore: () => void
}

export function OverdueWidget({
  overdueCount,
  overdueRecommendations,
  pendingId,
  undoPendingId,
  logs,
  onComplete,
  onUndo,
  onMore,
}: Props) {
  const top = overdueRecommendations
    .filter((r) => r.status === 'overdue' || r.status === 'very_overdue')
    .slice(0, 3)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <Clock3 aria-hidden="true" />
        <h2>Zaległe</h2>
      </header>
      <p className="widget-count">{overdueCount} zadań wymaga uwagi</p>
      {top.length === 0 ? (
        <p className="widget-empty">Brak zaległości. Wszystko w porządku.</p>
      ) : (
        <ul className="widget-list">
          {top.map((rec) => (
            <WidgetTaskRow
              key={rec.task.id}
              task={rec.task}
              roomName={rec.room?.name}
              reason={rec.reasons[0] ?? 'zaległe'}
              onComplete={onComplete}
              onUndo={onUndo}
              pendingId={pendingId}
              undoPendingId={undoPendingId}
              logs={logs}
            />
          ))}
        </ul>
      )}
      <button type="button" className="text-button widget-link" onClick={onMore}>
        Pokaż zaległe →
      </button>
    </section>
  )
}
