import { useMemo, useState } from 'react'
import { addWeeks, format, parseISO } from 'date-fns'
import { CalendarDays, ListTodo, TrendingUp, Users } from 'lucide-react'
import { categoryKindLabels } from '../lib/tasks'
import { useHouseholdMembers, useTaskLogs } from '../lib/taskLogs'
import type { AuthUser } from '../lib/homescore'
import { UserAvatar } from '../components/UserAvatar'
import { getMemberColor, getUserDisplayName } from '../lib/userDisplay'
import { getMonthChart } from '../lib/statistics'
import { MonthPointsChart } from '../components/charts/MonthPointsChart'
import { CATEGORY_KINDS, formatPoints, useScores } from '../lib/weekScore'
import { WeeklyGoalSection } from '../features/weekly/WeeklyGoalSection'
import { WeekHistoryEntry } from '../features/weekly/WeekHistoryEntry'

type WeekViewProps = {
  householdId: string
  isDesktop: boolean
  onNavigate: (path: string) => void
}

export function WeekView({ householdId, isDesktop, onNavigate }: WeekViewProps) {
  const [week, setWeek] = useState<string>()
  const scores = useScores(week)
  const summary = scores.data
  const weekStart = summary?.weekStart ?? ''
  const weekEnd = summary?.weekEnd ?? ''
  const logsQuery = useTaskLogs(householdId, { week_start: weekStart }, {
    enabled: Boolean(summary),
  })
  const membersQuery = useHouseholdMembers(householdId)

  const weekLogs = logsQuery.data ?? []
  const totalPoints = summary?.week.points ?? 0
  const withoutCooking = summary?.week.withoutCooking ?? 0
  const userScores = (membersQuery.data ?? []).map(({ user, expand }, index) => ({
    userId: user,
    userName: getUserDisplayName(expand?.user, 'Domownik'),
    color: getMemberColor(index),
    points: summary?.members[user]?.points ?? 0,
    tasksCount: summary?.members[user]?.tasksCount ?? 0,
    goalPoints: summary?.members[user]?.goalPoints ?? 0,
    withoutCooking: summary?.members[user]?.withoutCooking ?? 0,
  })).sort((a, b) => b.points - a.points || a.userName.localeCompare(b.userName, 'pl'))
  const memberUserById = useMemo(() => {
    const m = new Map<string, AuthUser>()
    for (const member of membersQuery.data ?? []) {
      if (member.expand?.user) m.set(member.user, member.expand.user)
    }
    return m
  }, [membersQuery.data])
  const categoryScores = CATEGORY_KINDS.map((kind) => ({
    kind,
    points: summary?.categories[kind]?.points ?? 0,
    tasksCount: summary?.categories[kind]?.tasksCount ?? 0,
  }))


  if (scores.isError || logsQuery.isError || membersQuery.isError) {
    return <p className="form-error">Nie udało się pobrać danych tygodnia.</p>
  }
  if (!summary || logsQuery.isLoading || membersQuery.isLoading) {
    return <p className="catalog-status">Ładowanie tygodnia…</p>
  }

  const weekLabel = [weekStart, weekEnd].map((day) => format(parseISO(day), 'dd.MM.yyyy')).join(' – ')
  const monthChart = getMonthChart(summary)
  const topTasks = summary.topTasks

  return (
    <div className="week-view">
      <div className="completion-actions">
        <button type="button" className="text-button" onClick={() => setWeek(format(addWeeks(parseISO(weekStart), -1), 'yyyy-MM-dd'))}>Poprzedni</button>
        <span>{weekLabel}</span>
        <button type="button" className="text-button" onClick={() => setWeek(format(addWeeks(parseISO(weekStart), 1), 'yyyy-MM-dd'))}>Następny</button>
        {week && <button type="button" className="text-button" onClick={() => setWeek(undefined)}>Bieżący</button>}
      </div>

      <section className="week-scores" aria-label="Wyniki tygodnia">
        <article className="score-tile">
          <p className="score-value">{formatPoints(totalPoints)} pkt</p>
          <p className="score-label">Wynik ogólny</p>
        </article>
        <article className="score-tile is-cleaning">
          <p className="score-value">{formatPoints(withoutCooking)} pkt</p>
          <p className="score-label">Bez gotowania</p>
        </article>
      </section>

      <section className="week-section" aria-label="Punkty per użytkownik">
        <header className="week-section-head">
          <Users aria-hidden="true" />
          <h2>Punkty członków</h2>
        </header>
        {membersQuery.isLoading ? (
          <p className="catalog-status">Ładowanie członków…</p>
        ) : userScores.length === 0 ? (
          <p className="catalog-status">Brak członków gospodarstwa.</p>
        ) : (
          <ul className="user-score-list" aria-label="Wyniki członków">
            {userScores.map((score) => (
              <li key={score.userId} className="user-score-entry">
                <span className="user-score-person">
                  <UserAvatar
                    user={memberUserById.get(score.userId)}
                    fallbackLabel={score.userName}
                  />
                  <span className="user-score-name">{score.userName}</span>
                </span>
                <span className="user-score-meta">
                  {formatPoints(score.points)} pkt · {formatPoints(score.withoutCooking)} bez gotowania · {formatPoints(score.goalPoints)} / {summary.target} do celu
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <WeeklyGoalSection
        weekStart={weekStart}
        target={summary.target}
        isDesktop={isDesktop}
      />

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
              <p className="category-count">{cat.tasksCount} zadań</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="week-section" aria-label="Historia tygodnia">
        <header className="week-section-head">
          <CalendarDays aria-hidden="true" />
          <h2>Historia tygodnia</h2>
        </header>
        {weekLogs.length === 0 ? (
          <article className="info-card history-empty week-history-empty">
            <CalendarDays aria-hidden="true" />
            <h3>W tym tygodniu nie ma jeszcze wykonanych zadań</h3>
            <p>Odhacz zadanie w widoku Dzisiaj, żeby pojawiło się w tygodniu.</p>
            <button className="text-button" type="button" onClick={() => onNavigate('/')}>
              Przejdź do Startu
            </button>
          </article>
        ) : (
          <ul className="history-list" aria-label="Wykonania tego tygodnia">
            {weekLogs.map((log) => (
              <WeekHistoryEntry key={log.id} log={log} />
            ))}
          </ul>
        )}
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
                  {t.count} wykonań · {formatPoints(t.points)} pkt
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
        <MonthPointsChart data={monthChart.daily} monthLabel={monthChart.label} />
      </section>
    </div>
  )
}
