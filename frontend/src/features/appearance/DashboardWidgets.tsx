import { CalendarDays, Timer, History, Wallet } from 'lucide-react'
import { ReminderDashboard } from '../reminders/Reminders'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { SessionState } from '../../lib/homescore'
import { useRecommendations, type TimeLimit } from '../../lib/recommendations'
import { useHouseholdMembers, useTaskLogs } from '../../lib/taskLogs'
import { useScores } from '../../lib/weekScore'
import { OverflowMenu } from '../../components/ui/OverflowMenu'
import { useViewSettings } from '../../lib/useViewSettings'
import { ActivityRow, QueryState, ScoreCards, TaskRow } from '../../components/ui/JournalRows'
import { api } from '../../lib/api'
import { expenseKeys, formatMoney, useExpenseCurrency, type Summary } from '../expenses/expenses'

export type WidgetProps = {
  session: SessionState
  navigate: (path: string) => void
  sendReminder: () => void
}

export function WeeklyWidget({ session, navigate: onNavigate }: WidgetProps) {
  const { t } = useTranslation()
  const members = useHouseholdMembers(session.household.id)
  const scores = useScores()
  return (
    <section>
      <header className="section-head">
        <h2><CalendarDays aria-hidden="true" />{t('dashboard.thisWeek')}</h2>
        <button className="link" onClick={() => onNavigate('/tydzien')}>
          {t('dashboard.fullWeek')}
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
  )
}

export function ReminderWidget({ session, navigate, sendReminder }: WidgetProps) {
  return <ReminderDashboard householdId={session.household.id} actor={session.user.id}
    onOpen={id => navigate(id ? '/przypomnienia/' + encodeURIComponent(id) : '/przypomnienia')} onSend={sendReminder} />
}

export function SuggestionsWidget({ session, navigate: onNavigate }: WidgetProps) {
  const { t } = useTranslation()
  const preference = 'homescore:dashboard:' + JSON.stringify([session.household.id, session.user.id])
  const [suggestionCount, setSuggestionCount] = useViewSettings(preference + ':suggestions', 3, stored => readCount(stored, 3))
  const [minutes, setMinutes] = useState<TimeLimit>('15')
  const suggestions = useRecommendations(minutes)
  return (
    <section className="card">
      <header className="section-head">
        <h2><Timer aria-hidden="true" />{t('dashboard.haveTime')}</h2>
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
        {t('dashboard.allTasks')}
      </button>
    </section>
  )
}

export function ActivityWidget({ session, navigate: onNavigate }: WidgetProps) {
  const { t } = useTranslation()
  const preference = 'homescore:dashboard:' + JSON.stringify([session.household.id, session.user.id])
  const [recentCount, setRecentCount] = useViewSettings(preference + ':recent', 4, stored => readCount(stored, 4))
  const scores = useScores()
  const today = scores.data?.today
  const logs = useTaskLogs(session.household.id, { dateTo: today, limit: String(recentCount) }, { enabled: Boolean(today) })
  const recent = logs.data
  return (
    <section className="card">
      <header className="section-head">
        <h2><History aria-hidden="true" />{t('dashboard.recent')}</h2>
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
        {t('dashboard.fullHistory')}
      </button>
    </section>
  )
}

export function ExpenseWidget({ session, navigate }: WidgetProps) {
  const { t } = useTranslation()
  const actor = session.user.id
  const identity = { household: session.household.id, actor }
  const currency = useExpenseCurrency(identity)
  const month = currency.data?.today.slice(0, 7)
  const end = month ? new Date(month + '-01T00:00:00Z') : undefined
  end?.setUTCMonth(end.getUTCMonth() + 1, 0)
  const query = month && end ? new URLSearchParams({
    dateFrom: month + '-01', dateTo: end.toISOString().slice(0, 10), payer: '', participant: '', category: '', q: '',
  }).toString() : ''
  const summary = useQuery({
    queryKey: [...expenseKeys(identity), 'summary', query], enabled: Boolean(query),
    queryFn: () => api<Summary>('/expenses/summary?' + query, 'GET', undefined, actor),
  })
  const own = summary.data?.members.find(item => item.member_id === actor)
  return <section className="card">
    <h2><Wallet aria-hidden="true" />{t('appearance.expensesWidget')}</h2>
    {currency.data && summary.data ? <>
      <strong className="score-value">{formatMoney(summary.data.total_minor, currency.data)}</strong>
      <p>{t('expense.paid', { amount: formatMoney(own?.paid_minor ?? 0, currency.data) })}
        {' · '}{t('expense.allocated', { amount: formatMoney(own?.allocated_minor ?? 0, currency.data) })}</p>
    </> : <QueryState failed={currency.isError || summary.isError} retry={currency.isError ? currency.refetch : summary.refetch} />}
    <button className="link" onClick={() => navigate('/wydatki')}>{t('expense.titleNav')}</button>
  </section>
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
