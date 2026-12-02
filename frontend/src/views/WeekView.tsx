import { displayDate } from '../lib/calendar'
import { useTranslation } from 'react-i18next'
import { lazy, Suspense, useState } from 'react'
import { addWeeks, format, parseISO } from 'date-fns'
import { CalendarDays, ListTodo, TrendingUp, ChevronLeft, ChevronRight } from 'lucide-react'
import { categoryKindLabels } from '../lib/tasks'
import { useHouseholdMembers, useTaskLogs } from '../lib/taskLogs'
import { ScoreCards, ActivityRow, QueryState } from '../components/ui/JournalRows'
import { getMonthChart } from '../lib/statistics'
const MonthPointsChart = lazy(() =>
  import('../components/charts/MonthPointsChart').then((module) => ({ default: module.MonthPointsChart })),
)
import { CATEGORY_KINDS, formatPoints, useScores } from '../lib/weekScore'
import { WeeklyGoalSection } from '../features/weekly/WeeklyGoalSection'

export function WeekView({ householdId }: { householdId: string }) {
  const { t } = useTranslation()
  const [week, setWeek] = useState<string>()
  const [statsOpen, setStatsOpen] = useState(false)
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
  const categoryScores = CATEGORY_KINDS.map((kind) => ({
    kind,
    points: summary?.categories[kind]?.points ?? 0,
    tasksCount: summary?.categories[kind]?.tasksCount ?? 0,
  }))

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
  const monthChart = getMonthChart(summary)
  const topTasks = summary.topTasks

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
      <details className="card stats-panel" onToggle={(e) => setStatsOpen(e.currentTarget.open)}>
        <summary>{t('weekly.stats')}</summary>
        <section className="week-section" aria-label={t('weekly.categoryBreakdown')}>
          <header className="week-section-head">
            <TrendingUp aria-hidden="true" />
            <h2>{t('weekly.categoryBreakdown')}</h2>
          </header>
          <ul className="category-breakdown" aria-label={t('weekly.categories')}>
            {categoryScores.map((cat) => (
              <li key={cat.kind} className={`category-tile kind-${cat.kind}`}>
                <p className="category-name">{t(categoryKindLabels[cat.kind])}</p>
                <p className="category-value">{formatPoints(cat.points)} {' ' + t('common.pointUnit')}</p>
                <p className="category-count">{t('weekly.completionCount', { count: cat.tasksCount })}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="week-section" aria-label={t('weekly.topTasks')}>
          <header className="week-section-head">
            <ListTodo aria-hidden="true" />
            <h2>{t('weekly.topTasks')}</h2>
          </header>
          {topTasks.length === 0 ? (
            <p className="catalog-status">{t('weekly.noCompletions')}</p>
          ) : (
            <ul className="user-score-list">
              {topTasks.map((task) => (
                <li key={task.taskId} className="user-score-entry">
                  <span className="user-score-name">{task.name}</span>
                  <span className="user-score-meta">
                    {t('weekly.completionCount', { count: task.count })} · {formatPoints(task.points)} {' ' + t('common.pointUnit')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="week-section" aria-label={t('weekly.monthHistory')}>
          <header className="week-section-head">
            <CalendarDays aria-hidden="true" />
            <h2>{t('weekly.monthHeading', { month: monthChart.label })}</h2>
          </header>
          {summary.monthly.tasksCount === 0 ? (
            <p>{t('weekly.noMonthCompletions')}</p>
          ) : (
            <>
              <ul className="week-summary" aria-label={t('weekly.monthSummary')}>
                <li className="summary-tile">
                  <p className="summary-value">{formatPoints(summary.monthly.points)} {' ' + t('common.pointUnit')}</p>
                  <p className="summary-label">{t('weekly.monthTotal')}</p>
                </li>
                <li className="summary-tile is-muted">
                  <p className="summary-value">{summary.monthly.tasksCount}</p>
                  <p className="summary-label">{t('weekly.completedTasks')}</p>
                </li>
                <li className="summary-tile is-muted">
                  <p className="summary-value">
                    {monthChart.bestDay !== null ? formatPoints(monthChart.bestDay) : '—'}
                  </p>
                  <p className="summary-label">{t('weekly.bestDay')}</p>
                </li>
              </ul>
              {statsOpen && (
                <Suspense fallback={<p>{t('weekly.loadingChart')}</p>}>
                  <MonthPointsChart data={monthChart.daily} monthLabel={monthChart.label} />
                </Suspense>
              )}
            </>
          )}
        </section>
      </details>
    </div>
  )
}
