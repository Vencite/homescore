import { Sparkles } from 'lucide-react'
import type { Recommendation } from '../../lib/recommendations'
import type { Task } from '../../lib/tasks'
import type { TaskLog } from '../../lib/taskLogs'
import { WidgetTaskRow } from './WidgetTaskRow'

interface Props {
  recommendations: Recommendation[]
  pendingId: string | null
  undoPendingId: string | null
  logs: TaskLog[]
  onComplete: (task: Task) => void
  onUndo: (task: Task) => void
  onMore: () => void
}

export function RecommendationsWidget({
  recommendations,
  pendingId,
  undoPendingId,
  logs,
  onComplete,
  onUndo,
  onMore,
}: Props) {
  const top = recommendations.slice(0, 3)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <Sparkles aria-hidden="true" />
        <h2>Co zrobić teraz?</h2>
      </header>
      {top.length === 0 ? (
        <p className="widget-empty">Brak rekomendacji na teraz.</p>
      ) : (
        <ul className="widget-list">
          {top.map((rec) => (
            <WidgetTaskRow
              key={rec.task.id}
              task={rec.task}
              roomName={rec.room?.name}
              reason={rec.reasons[0] ?? null}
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
        Więcej rekomendacji →
      </button>
    </section>
  )
}
