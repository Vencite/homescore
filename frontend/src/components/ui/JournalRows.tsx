import { Plus, LoaderCircle } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { relativeDay } from '../../lib/calendar'
import type { Task } from '../../lib/tasks'
import type { TaskLog, HouseholdMemberUser } from '../../lib/taskLogs'
import { formatPoints, type ScoreSummary } from '../../lib/weekScore'
import { useCompleteTask } from '../../lib/useCompleteTask'
import { UserAvatar } from '../UserAvatar'
import { getUserDisplayName } from '../../lib/userDisplay'

export function TaskRow({
  task,
  metadata,
  children,
  onSave,
}: {
  task: Task
  metadata?: string
  children?: ReactNode
  onSave?: () => Promise<boolean>
}) {
  const { save, busy } = useCompleteTask()
  const [saving, setSaving] = useState(false)
  return (
    <li className="journal-row">
      <div className="row-copy">
        <h3>{task.name}</h3>
        <p>
          {[task.expand?.room?.name, task.estimated_minutes ? task.estimated_minutes + ' min' : '', metadata]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <strong className="points">{formatPoints(task.points)} pkt</strong>
      {task.is_active && (
        <button
          className="add-icon"
          type="button"
          disabled={busy}
          aria-label={'Dodaj wykonanie: ' + task.name}
          onClick={async () => {
            setSaving(true)
            try {
              await (onSave ? onSave() : save({ task: task.id }))
            } finally {
              setSaving(false)
            }
          }}
        >
          {saving ? <LoaderCircle className="spin" /> : <Plus />}
        </button>
      )}
      {children}
    </li>
  )
}

export function ActivityRow({
  log,
  today,
  children,
  action,
}: {
  log: TaskLog
  today?: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <li className="journal-row">
      <UserAvatar user={log.expand?.user} />
      <div className="row-copy">
        <h3>{log.task_name_snapshot}</h3>
        <p>
          {[
            getUserDisplayName(log.expand?.user, 'Domownik'),
            log.expand?.task?.expand?.room?.name,
            relativeDay(log.completed_at, today),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {children}
      </div>
      <strong className="points">{formatPoints(log.points_snapshot)} pkt</strong>
      {action}
    </li>
  )
}

export function ScoreCards({ summary, members }: { summary: ScoreSummary; members: HouseholdMemberUser[] }) {
  return (
    <div className="scores">
      {members.map(({ user, expand }) => {
        const score = summary.members[user]
        const earned = score?.goalPoints ?? 0
        const goal = summary.target
        return (
          <article className="score-card" key={user}>
            <div className="person">
              <UserAvatar user={expand?.user} />
              <strong>{getUserDisplayName(expand?.user, 'Domownik')}</strong>
            </div>
            <div className="score-value">
              {formatPoints(earned)}{' '}
              <small>{goal === null ? 'pkt · brak celu' : '/ ' + formatPoints(goal) + ' pkt do celu'}</small>
            </div>
            {goal !== null && goal > 0 && (
              <progress aria-label="Postęp celu" max={goal} value={Math.min(earned, goal)} />
            )}
            <div className="score-metrics">
              <span>
                Łącznie <b>{formatPoints(score?.points ?? 0)} pkt</b>
              </span>
              {summary.excludedCategory && (
                <span>
                  Bez kategorii „{summary.excludedCategoryName}”{' '}
                  <b>{formatPoints(summary.additionalPoints[user] ?? 0)} pkt</b>
                </span>
              )}
            </div>
          </article>
        )
      })}
    </div>
  )
}

export function QueryState({ failed, retry }: { failed: boolean; retry: () => void }) {
  return failed ? (
    <p role="alert">
      Nie udało się pobrać danych. <button onClick={retry}>Ponów</button>
    </p>
  ) : (
    <div className="skeleton" role="status" aria-label="Ładowanie" />
  )
}
