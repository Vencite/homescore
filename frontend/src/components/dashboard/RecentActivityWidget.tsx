import { History } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { formatPoints } from '../../lib/weekScore'
import type { TaskLog } from '../../lib/taskLogs'

interface Props {
  logs: TaskLog[]
  onMore: () => void
}

export function RecentActivityWidget({ logs, onMore }: Props) {
  const recent = logs.filter((log) => !log.planned).slice(0, 5)
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <History aria-hidden="true" />
        <h2>Ostatnia aktywność</h2>
      </header>
      {recent.length === 0 ? (
        <p className="widget-empty">Brak wykonań. Odhacz pierwsze zadanie.</p>
      ) : (
        <ul className="widget-list">
          {recent.map((log) => {
            const day = log.completed_at?.slice(0, 10) ?? ''
            const pretty = day ? format(parseISO(day), 'dd.MM') : ''
            return (
              <li key={log.id} className="widget-activity-row">
                <span className="widget-task-name">{log.task_name_snapshot}</span>
                <ul className="task-meta">
                  <li>{formatPoints(log.points_snapshot)} pkt</li>
                  <li aria-hidden="true">·</li>
                  <li>{pretty}</li>
                </ul>
              </li>
            )
          })}
        </ul>
      )}
      <button type="button" className="text-button widget-link" onClick={onMore}>
        Pełna historia →
      </button>
    </section>
  )
}
