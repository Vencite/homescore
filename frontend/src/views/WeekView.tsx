import { displayDate } from '../lib/calendar'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { addWeeks, format, parseISO } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useHouseholdMembers, useTaskLogs } from '../lib/taskLogs'
import { ScoreCards, ActivityRow, QueryState } from '../components/ui/JournalRows'
import { useScores } from '../lib/weekScore'
import { WeeklyGoalSection } from '../features/weekly/WeeklyGoalSection'

export function WeekView({ householdId }: { householdId: string }) {
  const { t } = useTranslation()
  const [week, setWeek] = useState<string>()
  const scores = useScores(week)
  const summary = scores.data
  const weekStart = summary?.weekStart ?? ''
  const weekEnd = summary?.weekEnd ?? ''
  const logsQuery = useTaskLogs(
    householdId,
    { week_start: weekStart },
    {
      enabled: Boolean(summary),
    },
  )
  const membersQuery = useHouseholdMembers(householdId)

  const weekLogs = logsQuery.data ?? []
  if (scores.isError || logsQuery.isError || membersQuery.isError) {
    return (
      <QueryState
        failed
        retry={() => {
          void scores.refetch()
          void logsQuery.refetch()
          void membersQuery.refetch()
        }}
      />
    )
  }
  if (!summary || logsQuery.isLoading || membersQuery.isLoading) {
    return <QueryState failed={false} retry={scores.refetch} />
  }

  const weekLabel = [weekStart, weekEnd].map((day) => displayDate(day)).join(' – ')

  return (
    <div className="stack">
      <div className="week-picker">
        <button
          type="button"
          className="text-button"
          onClick={() => setWeek(format(addWeeks(parseISO(weekStart), -1), 'yyyy-MM-dd'))}
          aria-label={t('weekly.previous')}
        >
          <ChevronLeft />
        </button>
        <span>{weekLabel}</span>
        <button
          type="button"
          className="text-button"
          onClick={() => setWeek(format(addWeeks(parseISO(weekStart), 1), 'yyyy-MM-dd'))}
          aria-label={t('weekly.next')}
        >
          <ChevronRight />
        </button>
        {week && (
          <button type="button" className="text-button" onClick={() => setWeek(undefined)}>
            {t('weekly.current')}
          </button>
        )}
        <WeeklyGoalSection weekStart={weekStart} target={summary.target} />
      </div>
      <ScoreCards members={membersQuery.data ?? []} summary={summary} />
      {[false, true].map((planned) => {
        const entries = weekLogs.filter((log) => log.planned === planned)
        if (planned && !entries.length) return null
        return (
          <section className="card" key={String(planned)}>
            <h2>{planned ? t('completion.planned') : t('weekly.completions')}</h2>
            {entries.length ? (
              <ul>
                {entries.map((log) => (
                  <ActivityRow key={log.id} log={log} today={summary.today} />
                ))}
              </ul>
            ) : (
              <p>{t('weekly.noCompletions')}</p>
            )}
          </section>
        )
      })}
      <a className="link" href={'/statystyki?dateFrom=' + weekStart + '&dateTo=' + weekEnd}>
        {t('statistics.weekLink')}
      </a>
    </div>
  )
}
