import { useTranslation } from 'react-i18next'
import { Plus, LoaderCircle } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { relativeDay } from '../../lib/calendar'
import type { Task } from '../../lib/tasks'
import type { TaskLog, HouseholdMemberUser } from '../../lib/taskLogs'
import { formatPoints, type ScoreSummary } from '../../lib/weekScore'
import { useCompleteTask } from '../../lib/useCompleteTask'
import { UserAvatar } from '../UserAvatar'
import { getMemberColor, getUserDisplayName, memberColorIndex } from '../../lib/userDisplay'

export function TaskRow({
  task,
  metadata,
  hideRoom,
  children,
  onSave,
}: {
  task: Task
  metadata?: string
  hideRoom?: boolean
  children?: ReactNode
  onSave?: () => Promise<boolean>
}) {
  const { t } = useTranslation()
  const { save, busy } = useCompleteTask()
  const [saving, setSaving] = useState(false)
  return (
    <li className="journal-row">
      <div className="row-copy">
        <h3>{task.name}</h3>
        <p>
          {[!hideRoom && task.expand?.room?.name, task.estimated_minutes ? t('common.duration', { count: task.estimated_minutes }) : '', metadata]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <strong className="points">{formatPoints(task.points)} {' ' + t('common.pointUnit')}</strong>
      {task.is_active && (
        <button
          className="add-icon"
          type="button"
          disabled={busy}
          aria-label={t('completion.logNamed', { name: task.name })}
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
  const { t } = useTranslation()
  return (
    <li className="journal-row">
      <UserAvatar user={log.expand?.user} />
      <div className="row-copy">
        <h3>{log.task_name_snapshot}</h3>
        <p>
          {[
            getUserDisplayName(log.expand?.user, t('common.member')),
            log.expand?.task?.expand?.room?.name,
            relativeDay(log.completed_at, today),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {children}
      </div>
      <strong className="points">{formatPoints(log.points_snapshot)} {' ' + t('common.pointUnit')}</strong>
      {action}
    </li>
  )
}

export function ScoreCards({ summary, members }: { summary: ScoreSummary; members: HouseholdMemberUser[] }) {
  const { t } = useTranslation()
  return (
    <div className="scores">
      {members.map(({ user, expand }) => {
        const score = summary.members[user]
        const earned = score?.goalPoints ?? 0
        const goal = summary.target
        return (
          <article className="score-card" key={user} style={{ borderTopColor: getMemberColor(memberColorIndex(user)) }}>
            <div className="person">
              <UserAvatar user={expand?.user} />
              <strong>{getUserDisplayName(expand?.user, t('common.member'))}</strong>
            </div>
            <div className="score-value">
              {formatPoints(earned)}{' '}
              <small>{goal === null ? t('journal.noGoal') : t('journal.goalAmount', { points: formatPoints(goal) })}</small>
            </div>
            {goal !== null && goal > 0 && (
              <progress aria-label={t('journal.goalProgress')} max={goal} value={Math.min(earned, goal)} />
            )}
            <div className="score-metrics">
              <span>
                {t('journal.total')}{' '} <b>{formatPoints(score?.points ?? 0)} {' ' + t('common.pointUnit')}</b>
              </span>
              {summary.excludedCategory && (
                <span>
                  {t('journal.excluding', { name: summary.excludedCategorySystemName ? t(`category.${summary.excludedCategory}`) : summary.excludedCategoryName })}{' '}
                  <b>{formatPoints(summary.additionalPoints[user] ?? 0)} {' ' + t('common.pointUnit')}</b>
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
  const { t } = useTranslation()
  return failed ? (
    <p role="alert">
      {t('common.loadFailed')}{' '} <button onClick={retry}>{t('common.retryShort')}</button>
    </p>
  ) : (
    <div className="skeleton" role="status" aria-label={t('common.loading')} />
  )
}
