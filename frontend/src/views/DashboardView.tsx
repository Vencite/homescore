import { ReminderDashboard } from '../features/reminders/Reminders'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Search, ArrowRight } from 'lucide-react'
import { useRecommendations, type TimeLimit } from '../lib/recommendations'
import { useHouseholdMembers, useTaskLogs } from '../lib/taskLogs'
import { useScores } from '../lib/weekScore'
import { ActivityRow, QueryState, ScoreCards, TaskRow } from '../components/ui/JournalRows'

export function DashboardView({
  householdId,
  actor,
  onReminders,
  onSearch,
  onSendReminder,
  onNavigate,
}: {
  householdId: string
  actor: string
  onReminders: (id?: string) => void
  onSearch: () => void
  onSendReminder: () => void
  onNavigate: (path: string) => void
}) {
  const { t } = useTranslation()
  const [minutes, setMinutes] = useState<TimeLimit>('15')
  const suggestions = useRecommendations(minutes)
  const members = useHouseholdMembers(householdId)
  const scores = useScores()
  const today = scores.data?.today
  const logs = useTaskLogs(householdId, { dateTo: today, limit: '4' }, { enabled: Boolean(today) })
  const recent = logs.data
  return (
    <div className="stack">
      <button className="search-launch" onClick={onSearch}>
        <Search /> {' ' + t('dashboard.search')}
      </button>
      <section>
        <header className="section-head">
          <h2>{t('dashboard.thisWeek')}</h2>
          <button className="link" onClick={() => onNavigate('/tydzien')}>
            {t('dashboard.fullWeek')}{' '} <ArrowRight />
          </button>
        </header>
        {members.isSuccess && scores.isSuccess ? (
          <ScoreCards members={members.data} summary={scores.data} />
        ) : (
          <QueryState
            failed={members.isError || scores.isError}
            retry={() => {
              void members.refetch()
              void scores.refetch()
            }}
          />
        )}
      </section>
      <ReminderDashboard householdId={householdId} actor={actor} onOpen={onReminders} onSend={onSendReminder} />
      <div className="dashboard-columns">
        <section className="card">
          <h2>{t('dashboard.haveTime')}</h2>
          <div className="segments">
            {(['5', '15', '30'] as const).map((time) => (
              <button key={time} aria-pressed={minutes === time} onClick={() => setMinutes(time)}>
                {t('dashboard.durationLimit', { count: Number(time) })}
              </button>
            ))}
          </div>
          {!suggestions.isSuccess ? (
            <QueryState failed={suggestions.isError} retry={suggestions.refetch} />
          ) : suggestions.data.length ? (
            <ul>
              {suggestions.data.slice(0, 3).map(({ task }) => (
                <TaskRow key={task.id} task={task} metadata={task.statusInfo.daysOverdue > 0
                  ? t('taskStatus.overdue', { count: task.statusInfo.daysOverdue })
                  : t(`taskStatus.${task.statusInfo.status}`)} />
              ))}
            </ul>
          ) : (
            <p>{t('dashboard.noSuggestions', { limit: minutes })}</p>
          )}
          <button className="link" onClick={() => onNavigate('/zadania')}>
            {t('dashboard.allTasks')}{' '} <ArrowRight />
          </button>
        </section>
        <section className="card">
          <h2>{t('dashboard.recent')}</h2>
          {!logs.isSuccess ? (
            <QueryState failed={logs.isError || scores.isError} retry={scores.isError ? scores.refetch : logs.refetch} />
          ) : recent?.length ? (
            <ul>
              {recent.map((log) => (
                <ActivityRow key={log.id} log={log} today={scores.data?.today} />
              ))}
            </ul>
          ) : (
            <p>{t('dashboard.noActivity')}</p>
          )}
          <button className="link" onClick={() => onNavigate('/historia')}>
            {t('dashboard.fullHistory')}{' '} <ArrowRight />
          </button>
        </section>
      </div>
    </div>
  )
}
