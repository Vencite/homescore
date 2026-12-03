import { ReminderDashboard } from '../features/reminders/Reminders'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Search, ArrowRight } from 'lucide-react'
import { useRecommendations, type TimeLimit } from '../lib/recommendations'
import { useHouseholdMembers, useTaskLogs } from '../lib/taskLogs'
import { useScores } from '../lib/weekScore'
import { OverflowMenu } from '../components/ui/OverflowMenu'
import { useViewSettings } from '../lib/useViewSettings'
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
  const preference = 'homescore:dashboard:' + JSON.stringify([householdId, actor])
  const [suggestionCount, setSuggestionCount] = useViewSettings(preference + ':suggestions', 3, stored => readCount(stored, 3))
  const [recentCount, setRecentCount] = useViewSettings(preference + ':recent', 4, stored => readCount(stored, 4))
  const [minutes, setMinutes] = useState<TimeLimit>('15')
  const suggestions = useRecommendations(minutes)
  const members = useHouseholdMembers(householdId)
  const scores = useScores()
  const today = scores.data?.today
  const logs = useTaskLogs(householdId, { dateTo: today, limit: String(recentCount) }, { enabled: Boolean(today) })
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
          <header className="section-head">
            <h2>{t('dashboard.haveTime')}</h2>
            <PanelCount title={t('dashboard.haveTime')} count={suggestionCount} onChange={setSuggestionCount} initial={3} />
          </header>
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
              {suggestions.data.slice(0, suggestionCount).map(({ task }) => (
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
          <header className="section-head">
            <h2>{t('dashboard.recent')}</h2>
            <PanelCount title={t('dashboard.recent')} count={recentCount} onChange={setRecentCount} initial={4} />
          </header>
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

function countOptions(initial: number) {
  return initial === 4 ? [3, 4, 5, 10] : [3, 5, 10]
}

function readCount(stored: string | null, initial: number) {
  const count = Number(stored)
  return countOptions(initial).includes(count) ? count : initial
}

function PanelCount({ title, count, onChange, initial }: {
  title: string; count: number; onChange: (count: number) => void; initial: number
}) {
  const { t } = useTranslation()
  return <OverflowMenu label={t('dashboard.panelOptions', { title })}>{close =>
    countOptions(initial).map(value => <button key={value} type="button" aria-pressed={count === value} onClick={() => {
      onChange(value)
      close()
    }}>{t('dashboard.showItems', { count: value })}</button>)
  }</OverflowMenu>
}
