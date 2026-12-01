import { useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import { CalendarDays, ListTodo, Target, TrendingUp, Users } from 'lucide-react'
import { categoryKindLabels, useTasks, type Room } from '../lib/tasks'
import { useHouseholdMembers, useTaskLogs } from '../lib/taskLogs'
import type { AuthUser } from '../lib/homescore'
import { UserAvatar } from '../components/UserAvatar'
import { getMemberColor, getUserDisplayName } from '../lib/userDisplay'
import { buildTaskStatusMap } from '../lib/taskStatus'
import { getMonthChart, getWeekChart } from '../lib/statistics'
import { WeekPointsChart } from '../components/charts/WeekPointsChart'
import { CategoryChart } from '../components/charts/CategoryChart'
import { MonthPointsChart } from '../components/charts/MonthPointsChart'
import { getRoomStatusSummary, ROOM_STATUS_LABELS } from '../lib/roomStatus'
import { CATEGORY_KINDS, formatPoints, goalProgress, useScores } from '../lib/weekScore'
import { WeeklyGoalSection } from '../features/weekly/WeeklyGoalSection'
import { WeekHistoryEntry } from '../features/weekly/WeekHistoryEntry'

type WeekViewProps = {
  householdId: string
  isDesktop: boolean
  onNavigate: (path: string) => void
}

export function WeekView({ householdId, isDesktop, onNavigate }: WeekViewProps) {
  const scores = useScores()
  const summary = scores.data
  const weekStart = summary?.weekStart ?? ''
  const weekEnd = summary?.weekEnd ?? ''
  const logsQuery = useTaskLogs(householdId, { dateFrom: weekStart, dateTo: weekEnd }, {
    enabled: Boolean(summary),
  })
  const allLogsQuery = useTaskLogs(householdId)
  const membersQuery = useHouseholdMembers(householdId)

  const weekLogs = logsQuery.data ?? []
  const totalPoints = summary?.week.points ?? 0
  const cleaningPoints = summary?.categories.cleaning?.points ?? 0
  const userScores = (membersQuery.data ?? []).map(({ user, expand }, index) => ({
    userId: user,
    userName: getUserDisplayName(expand?.user, 'Domownik'),
    color: getMemberColor(index),
    points: summary?.members[user]?.points ?? 0,
    tasksCount: summary?.members[user]?.tasksCount ?? 0,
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
  const progress = goalProgress(totalPoints, summary?.target ?? 0)

  const tasksQuery = useTasks(householdId)
  const tasks = tasksQuery.data
  const logsAll = allLogsQuery.data
  const statusMap = useMemo(() => buildTaskStatusMap(tasks ?? []), [tasks])
  const rooms = useMemo(() => {
    const seen = new Map<string, Room>()
    for (const t of tasks ?? []) {
      const r = t.expand?.room
      if (r && !seen.has(r.id)) seen.set(r.id, r)
    }
    return Array.from(seen.values())
  }, [tasks])

  const neglectedRooms = useMemo(
    () => getRoomStatusSummary(rooms, tasks ?? [], statusMap, logsAll ?? [])
      .filter((room) => room.status !== 'ok').slice(0, 5),
    [rooms, tasks, statusMap, logsAll],
  )

  if (scores.isError || logsQuery.isError || membersQuery.isError || tasksQuery.isError || allLogsQuery.isError) {
    return <p className="form-error">Nie udało się pobrać danych tygodnia.</p>
  }
  if (!summary || logsQuery.isLoading || membersQuery.isLoading || tasksQuery.isLoading || allLogsQuery.isLoading) {
    return <p className="catalog-status">Ładowanie tygodnia…</p>
  }

  const weekLabel = [weekStart, weekEnd].map((day) => format(parseISO(day), 'dd.MM')).join(' – ')
  const weekMemberDaily = getWeekChart(summary, userScores)
  const monthChart = getMonthChart(summary)
  const topTasks = summary.topTasks

  return (
    <div className="week-view">
      <p className="week-meta">Tydzień {weekLabel} · od poniedziałku do niedzieli</p>

      <section className="week-summary" aria-label="Podsumowanie tygodnia">
        <article className="summary-tile">
          <ListTodo aria-hidden="true" />
          <p className="summary-value">{formatPoints(totalPoints)} pkt</p>
          <p className="summary-label">Wynik ogólny</p>
        </article>
        <article className="summary-tile is-muted">
          <CalendarDays aria-hidden="true" />
          <p className="summary-value">{summary.week.tasksCount}</p>
          <p className="summary-label">Wykonane zadania</p>
        </article>
      </section>

      <section className="week-scores" aria-label="Wyniki tygodnia">
        <article className="score-tile">
          <p className="score-value">{formatPoints(totalPoints)} pkt</p>
          <p className="score-label">Wynik ogólny</p>
        </article>
        <article className="score-tile is-cleaning">
          <p className="score-value">{formatPoints(cleaningPoints)} pkt</p>
          <p className="score-label">Wynik porządkowy</p>
        </article>
      </section>

      <section className="week-section" aria-label="Punkty domowników dzień po dniu">
        <header className="week-section-head">
          <TrendingUp aria-hidden="true" />
          <h2>Punkty domowników</h2>
        </header>
        {userScores.length === 0 ? (
          <p className="catalog-status">Brak członków gospodarstwa.</p>
        ) : (
          <WeekPointsChart data={weekMemberDaily} members={userScores} />
        )}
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
                  {formatPoints(score.points)} pkt · {score.tasksCount} zadań
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <WeeklyGoalSection
        weekStart={weekStart}
        target={summary.target}
        progress={progress}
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
              Wróć do Dzisiaj →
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

      <section className="week-section" aria-label="Wykres kategorii">
        <header className="week-section-head">
          <TrendingUp aria-hidden="true" />
          <h2>Wykres kategorii</h2>
        </header>
        <CategoryChart data={categoryScores} />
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

      <section className="week-section" aria-label="Najbardziej zaniedbane pomieszczenia">
        <header className="week-section-head">
          <Target aria-hidden="true" />
          <h2>Najbardziej zaniedbane pomieszczenia</h2>
        </header>
        {neglectedRooms.length === 0 ? (
          <p className="catalog-status">Brak zaniedbanych pomieszczeń.</p>
        ) : (
          <ul className="user-score-list">
            {neglectedRooms.map((r) => {
              const name = rooms.find((x) => x.id === r.roomId)?.name ?? '—'
              return (
                <li key={r.roomId} className="user-score-entry">
                  <span className="user-score-name">{name}</span>
                  <span className="user-score-meta">
                    {ROOM_STATUS_LABELS[r.status]} · {r.overdue + r.veryOverdue} zaległych
                  </span>
                </li>
              )
            })}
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
