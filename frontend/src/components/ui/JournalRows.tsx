import { useTranslation } from 'react-i18next'
import { Check, Plus, LoaderCircle, UserRound, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { relativeDay } from '../../lib/calendar'
import type { Task } from '../../lib/tasks'
import type { TaskLog, HouseholdMemberUser } from '../../lib/taskLogs'
import { formatPoints, type ScoreSummary } from '../../lib/weekScore'
import { useCompleteTask } from '../../lib/useCompleteTask'
import { UserAvatar } from '../UserAvatar'
import { motionDuration } from './motion'
import { getMemberColor, getUserDisplayName, memberColorIndex } from '../../lib/userDisplay'

export function TaskRow({
  task,
  metadata,
  hideRoom,
  children,
  onSave,
  preserveFocus,
  action,
}: {
  task: Task
  metadata?: string
  hideRoom?: boolean
  children?: ReactNode
  onSave?: (covered?: string[]) => Promise<boolean>
  preserveFocus?: () => boolean
  action?: { label: string; icon: LucideIcon }
}) {
  const { t } = useTranslation()
  const { save, busy } = useCompleteTask()
  const [saving, setSaving] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  useEffect(() => {
    if (!acknowledged) return
    const style = getComputedStyle(document.documentElement)
    const timer = window.setTimeout(() => setAcknowledged(false), motionDuration(style, '--motion-success-hold'))
    return () => window.clearTimeout(timer)
  }, [acknowledged])
  const [omitted, setOmitted] = useState<string[]>([])
  const covers = action ? [] : task.covers ?? []
  const Icon = action?.icon ?? Plus
  return (
    <li className="journal-row task-row" data-saved={acknowledged ? '' : undefined}>
      <div className="row-copy">
        <h3 className="task-headline">{task.scope === 'personal' && <UserRound size={15} aria-label={t('workload.personal')} />}{task.name}</h3>
        <p>
          {[!hideRoom && task.expand?.room?.name, task.estimated_minutes ? t('common.duration', { count: task.estimated_minutes }) : '', metadata]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {task.is_active && <CoverageSelection covers={covers} omitted={omitted} onChange={setOmitted} />}
      </div>
      <strong className="points">{formatPoints(task.points)} {' ' + t('common.pointUnit')}</strong>
      {task.is_active && (
        <button
          className="add-icon"
          type="button"
          disabled={busy && !preserveFocus}
          aria-disabled={preserveFocus && busy}
          aria-label={action?.label ?? t('completion.logNamed', { name: task.name })}
          onMouseDown={event => {
            // Touch taps can also dispatch mousedown before the native click.
            if (event.button === 0 && preserveFocus?.()) event.preventDefault()
          }}
          onClick={async () => {
            if (busy) return
            setAcknowledged(false)
            setSaving(true)
            try {
              const selected = covers.length ? covers.filter(child => !omitted.includes(child.id)).map(child => child.id) : undefined
              const saved = await (onSave ? onSave(selected) : save({ task: task.id, covered_tasks: selected }))
              if (saved) {
                setOmitted([])
                setAcknowledged(true)
              }
            } finally {
              setSaving(false)
            }
          }}
        >
          {saving ? <LoaderCircle className="spin" aria-hidden="true" />
            : acknowledged ? <Check className="completion-check" aria-hidden="true" /> : <Icon aria-hidden="true" />}
        </button>
      )}
      {children}
    </li>
  )
}

export function CoverageSelection({ covers, omitted, onChange }: {
  covers: NonNullable<Task['covers']>; omitted: string[]; onChange: (ids: string[]) => void
}) {
  const { t } = useTranslation()
  if (!covers.length) return null
  return <details>
    <summary>{t('workload.covers')} ({covers.filter(item => !omitted.includes(item.id)).length})</summary>
    {covers.map(child => <label key={child.id}>
      <input type="checkbox" checked={!omitted.includes(child.id)}
        onChange={event => onChange(event.target.checked ? omitted.filter(id => id !== child.id) : [...omitted,child.id])} />
      {child.name}
    </label>)}
  </details>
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
          <article className="score-card" key={user} style={{ '--progress-color': getMemberColor(memberColorIndex(user)) } as CSSProperties}>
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
      {t('common.loadFailed')}{' '} <button type="button" onClick={retry}>{t('common.retryShort')}</button>
    </p>
  ) : (
    <div className="skeleton" role="status" aria-label={t('common.loading')} />
  )
}
