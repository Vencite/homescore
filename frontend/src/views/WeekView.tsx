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

  const weekLabel = [weekStart, weekEnd].map((day) => format(parseISO(day), 'dd.MM.yyyy')).join(' – ')
  const monthChart = getMonthChart(summary)
  const plurals = new Intl.PluralRules('pl')
  const countLabel = (n: number) =>
    n + ' ' + ({ one: 'wykonanie', few: 'wykonania' }[plurals.select(n) as 'one' | 'few'] ?? 'wykonań')
  const topTasks = summary.topTasks

  return (
    <div className="stack">
      <div className="week-picker">
        <button
          type="button"
          className="text-button"
          onClick={() => setWeek(format(addWeeks(parseISO(weekStart), -1), 'yyyy-MM-dd'))}
          aria-label="Poprzedni tydzień"
        >
          <ChevronLeft />
        </button>
        <span>{weekLabel}</span>
        <button
          type="button"
          className="text-button"
          onClick={() => setWeek(format(addWeeks(parseISO(weekStart), 1), 'yyyy-MM-dd'))}
          aria-label="Następny tydzień"
        >
          <ChevronRight />
        </button>
        {week && (
          <button type="button" className="text-button" onClick={() => setWeek(undefined)}>
            Bieżący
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
            <h2>{planned ? 'Planowane' : 'Wykonania w tym tygodniu'}</h2>
            {entries.length ? (
              <ul>
                {entries.map((log) => (
                  <ActivityRow key={log.id} log={log} today={summary.today} />
                ))}
              </ul>
            ) : (
              <p>Brak wykonań w tym tygodniu.</p>
            )}
          </section>
        )
      })}
      <details className="card stats-panel" onToggle={(e) => setStatsOpen(e.currentTarget.open)}>
        <summary>Szczegóły statystyk</summary>
        <section className="week-section" aria-label="Podział według kategorii">
          <header className="week-section-head">
            <TrendingUp aria-hidden="true" />
            <h2>Podział według kategorii</h2>
          </header>
          <ul className="category-breakdown" aria-label="Kategorie tygodnia">
            {categoryScores.map((cat) => (
              <li key={cat.kind} className={`category-tile kind-${cat.kind}`}>
                <p className="category-name">{categoryKindLabels[cat.kind]}</p>
                <p className="category-value">{formatPoints(cat.points)} pkt</p>
                <p className="category-count">{countLabel(cat.tasksCount)}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="week-section" aria-label="Najczęściej wykonywane zadania">
          <header className="week-section-head">
            <ListTodo aria-hidden="true" />
            <h2>Najczęściej wykonywane zadania</h2>
          </header>
          {topTasks.length === 0 ? (
            <p className="catalog-status">Brak wykonań w tym tygodniu.</p>
          ) : (
            <ul className="user-score-list">
              {topTasks.map((t) => (
                <li key={t.taskId} className="user-score-entry">
                  <span className="user-score-name">{t.name}</span>
                  <span className="user-score-meta">
                    {countLabel(t.count)} · {formatPoints(t.points)} pkt
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="week-section" aria-label="Historia miesiąca">
          <header className="week-section-head">
            <CalendarDays aria-hidden="true" />
            <h2>Historia miesiąca — {monthChart.label}</h2>
          </header>
          {summary.monthly.tasksCount === 0 ? (
            <p>W tym miesiącu nie zapisano wykonań.</p>
          ) : (
            <>
              <ul className="week-summary" aria-label="Podsumowanie miesiąca">
                <li className="summary-tile">
                  <p className="summary-value">{formatPoints(summary.monthly.points)} pkt</p>
                  <p className="summary-label">Suma w miesiącu</p>
                </li>
                <li className="summary-tile is-muted">
                  <p className="summary-value">{summary.monthly.tasksCount}</p>
                  <p className="summary-label">Wykonane zadania</p>
                </li>
                <li className="summary-tile is-muted">
                  <p className="summary-value">
                    {monthChart.bestDay !== null ? formatPoints(monthChart.bestDay) : '—'}
                  </p>
                  <p className="summary-label">Najlepszy dzień (pkt)</p>
                </li>
              </ul>
              {statsOpen && (
                <Suspense fallback={<p>Ładowanie wykresu…</p>}>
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
