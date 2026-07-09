import { Zap } from 'lucide-react'
import type { Task } from '../../lib/tasks'
import type { TaskLog } from '../../lib/taskLogs'
import { WidgetTaskRow } from './WidgetTaskRow'

interface Props {
  tasks: Task[]
  pendingId: string | null
  undoPendingId: string | null
  logs: TaskLog[]
  onComplete: (task: Task) => void
  onUndo: (task: Task) => void
  onMore: () => void
}

export function QuickPointsWidget({
  tasks,
  pendingId,
  undoPendingId,
  logs,
  onComplete,
  onUndo,
  onMore,
}: Props) {
  const quick = tasks.filter((t) => t.task_type === 'quick').slice(0, 3)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <Zap aria-hidden="true" />
        <h2>Szybkie punkty</h2>
      </header>
      {quick.length === 0 ? (
        <p className="widget-empty">Brak szybkich zadań.</p>
      ) : (
        <ul className="widget-list">
          {quick.map((t) => (
            <WidgetTaskRow
              key={t.id}
              task={t}
              roomName={t.expand?.room?.name}
              reason="szybkie"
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
        Pokaż szybkie →
      </button>
    </section>
  )
}
