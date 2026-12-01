import { format, parseISO } from 'date-fns'
import { UserAvatar } from '../../components/UserAvatar'
import type { TaskLog } from '../../lib/taskLogs'
import { categoryKindLabels } from '../../lib/tasks'
import { getUserDisplayName } from '../../lib/userDisplay'
import { formatPoints } from '../../lib/weekScore'

export function WeekHistoryEntry({ log }: { log: TaskLog }) {
  const executorLabel = getUserDisplayName(log.expand?.user, 'Domownik')
  const roomName = log.expand?.task?.expand?.room?.name ?? null
  const categoryName = log.expand?.task?.expand?.category?.name ?? null
  const kind = log.expand?.task?.expand?.category?.kind
  const kindLabel = kind ? categoryKindLabels[kind] : null

  return (
    <li className="history-entry">
      <div className="history-entry-with-avatar">
        <UserAvatar user={log.expand?.user} fallbackLabel={executorLabel} />
        <div className="history-entry-main">
          <div className="history-entry-headline">
            <h3>{log.task_name_snapshot}</h3>
            <span className="points-pill">{formatPoints(log.points_snapshot)} pkt</span>
          </div>
          <ul className="task-meta">
            <li>{executorLabel}</li>
            <li aria-hidden="true">·</li>
            <li>{format(parseISO(log.completed_at), 'dd.MM.yyyy')}</li>
            {roomName ? (
              <>
                <li aria-hidden="true">·</li>
                <li>{roomName}</li>
              </>
            ) : null}
            {categoryName ? (
              <>
                <li aria-hidden="true">·</li>
                <li>{kindLabel ?? categoryName}</li>
              </>
            ) : null}
          </ul>
          {log.planned && <p className="history-note">Planowane</p>}
          {log.note ? <p className="history-note">{log.note}</p> : null}
        </div>
      </div>
    </li>
  )
}
