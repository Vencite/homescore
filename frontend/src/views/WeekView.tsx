import { useMemo, useState, type FormEvent } from 'react'
import { format, parse } from 'date-fns'
import { CalendarDays, ListTodo, Target, TrendingUp, Users, X } from 'lucide-react'
import { categoryKindLabels, useTasks, type Room } from '../lib/tasks'
import { useHouseholdMembers, useTaskLogs, type TaskLog } from '../lib/taskLogs'
import type { AuthUser } from '../lib/homescore'
import { UserAvatar } from '../components/UserAvatar'
import { getUserDisplayName } from '../lib/userDisplay'
import { buildTaskStatusMap } from '../lib/taskStatus'
import {
  getWeekMemberDailyPoints,
  getMonthSummary,
  getTopTasks,
  getNeglectedRooms,
} from '../lib/statistics'
import { WeekPointsChart } from '../components/charts/WeekPointsChart'
import { CategoryChart } from '../components/charts/CategoryChart'
import { MonthPointsChart } from '../components/charts/MonthPointsChart'
import { ROOM_STATUS_LABELS } from '../lib/roomStatus'
import {
  filterLogsThisWeek,
  formatPoints,
  formatWeekRange,
  getWeekDateRange,
  goalProgress,
  scorePerCategory,
  scorePerUser,
  sumCleaningPoints,
  sumPoints,
  type TaskCategoryKind,
} from '../lib/weekScore'
import { useUpsertWeeklyGoal, useWeeklyGoal } from '../lib/weeklyGoals'

type WeekViewProps = {
  householdId: string
  isDesktop: boolean
  onNavigate: (path: string) => void
}

function formatCompletedAt(value: string): string {
  const datePart = value.slice(0, 10)
  try {
    const parsed = parse(datePart, 'yyyy-MM-dd', new Date())
    return format(parsed, 'dd.MM.yyyy')
  } catch {
    return datePart
  }
}

export function WeekView({ householdId, isDesktop, onNavigate }: WeekViewProps) {
  const weekRange = useMemo(() => getWeekDateRange(), [])
  const weekLabel = useMemo(() => formatWeekRange(), [])

  const logsQuery = useTaskLogs(householdId, weekRange)
  const membersQuery = useHouseholdMembers(householdId)
  const goalQuery = useWeeklyGoal(householdId, weekRange.dateFrom)

  const weekLogs = useMemo(
    () => filterLogsThisWeek(logsQuery.data ?? []),
    [logsQuery.data],
  )
  const totalPoints = useMemo(() => sumPoints(weekLogs), [weekLogs])
  const cleaningPoints = useMemo(() => sumCleaningPoints(weekLogs), [weekLogs])
  const userScores = useMemo(
    () => scorePerUser(weekLogs, membersQuery.data ?? []),
    [weekLogs, membersQuery.data],
  )
  const memberUserById = useMemo(() => {
    const m = new Map<string, AuthUser>()
    for (const member of membersQuery.data ?? []) {
      if (member.expand?.user) m.set(member.user, member.expand.user)
    }
    return m
  }, [membersQuery.data])
  const categoryScores = useMemo(() => scorePerCategory(weekLogs), [weekLogs])
  const progress = useMemo(
    () => goalProgress(totalPoints, goalQuery.data?.target_points ?? 0),
    [totalPoints, goalQuery.data?.target_points],
  )

  const tasksQuery = useTasks(householdId)
  const tasks = tasksQuery.data ?? []
  const logsAll = useMemo(() => logsQuery.data ?? [], [logsQuery.data])
  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logsAll), [tasks, logsAll])
  const rooms = useMemo(() => {
    const seen = new Map<string, Room>()
    for (const t of tasks) {
      const r = t.expand?.room
      if (r && !seen.has(r.id)) seen.set(r.id, r)
    }
    return Array.from(seen.values())
  }, [tasks])

  const weekMemberDaily = useMemo(() => getWeekMemberDailyPoints(weekLogs, userScores), [weekLogs, userScores])
  const monthSummary = useMemo(() => getMonthSummary(logsAll), [logsAll])
  const topTasks = useMemo(() => getTopTasks(weekLogs), [weekLogs])
  const neglectedRooms = useMemo(
    () => getNeglectedRooms(rooms, tasks, statusMap, logsAll),
    [rooms, tasks, statusMap, logsAll],
  )

  const isLoading = logsQuery.isLoading || membersQuery.isLoading
  const isError = logsQuery.isError || membersQuery.isError

  return (
    <div className="week-view">
      <p className="week-meta">Tydzień {weekLabel} · od poniedziałku do niedzieli</p>

      {isError ? (
        <p className="form-error">Nie udało się pobrać danych tygodnia.</p>
      ) : isLoading ? (
        <p className="catalog-status">Ładowanie tygodnia…</p>
      ) : null}

      <section className="week-summary" aria-label="Podsumowanie tygodnia">
        <article className="summary-tile">
          <ListTodo aria-hidden="true" />
          <p className="summary-value">{formatPoints(totalPoints)} pkt</p>
          <p className="summary-label">Wynik ogólny</p>
        </article>
        <article className="summary-tile is-muted">
          <CalendarDays aria-hidden="true" />
          <p className="summary-value">{weekLogs.length}</p>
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
        householdId={householdId}
        weekStart={weekRange.dateFrom}
        goal={goalQuery.data ?? null}
        isLoading={goalQuery.isLoading}
        isError={goalQuery.isError}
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
          <h2>Historia miesiąca — {monthSummary.monthLabel}</h2>
        </header>
        <ul className="week-summary" aria-label="Podsumowanie miesiąca">
          <li className="summary-tile">
            <p className="summary-value">{formatPoints(monthSummary.totalPoints)} pkt</p>
            <p className="summary-label">Suma w miesiącu</p>
          </li>
          <li className="summary-tile is-muted">
            <p className="summary-value">{monthSummary.tasksCount}</p>
            <p className="summary-label">Wykonane zadania</p>
          </li>
          <li className="summary-tile is-muted">
            <p className="summary-value">
              {monthSummary.bestDay ? formatPoints(monthSummary.bestDay.points) : '—'}
            </p>
            <p className="summary-label">Najlepszy dzień (pkt)</p>
          </li>
        </ul>
        <MonthPointsChart data={monthSummary.daily} monthLabel={monthSummary.monthLabel} />
      </section>
    </div>
  )
}

function WeekHistoryEntry({ log }: { log: TaskLog }) {
  const executorLabel = getUserDisplayName(log.expand?.user, 'Domownik')
  const roomName = log.expand?.task?.expand?.room?.name ?? null
  const categoryName = log.expand?.task?.expand?.category?.name ?? null
  const kind = log.expand?.task?.expand?.category?.kind as TaskCategoryKind | undefined
  const kindLabel = kind ? categoryKindLabels[kind] : null

  return (
    <li className="history-entry">
      <div className="history-entry-with-avatar">
        <UserAvatar user={log.expand?.user} fallbackLabel={executorLabel} />
        <div className="history-entry-main">
          <div className="history-entry-headline">
            <h3>{log.task_name_snapshot}</h3>
            <span className="points-pill">{formatPoints(log.points_snapshot)} pkt</span>
          </div>
          <ul className="task-meta">
            <li>{executorLabel}</li>
            <li aria-hidden="true">·</li>
            <li>{formatCompletedAt(log.completed_at)}</li>
            {roomName ? (
              <>
                <li aria-hidden="true">·</li>
                <li>{roomName}</li>
              </>
            ) : null}
            {categoryName ? (
              <>
                <li aria-hidden="true">·</li>
                <li>{kindLabel ?? categoryName}</li>
              </>
            ) : null}
          </ul>
          {log.note ? <p className="history-note">{log.note}</p> : null}
        </div>
      </div>
    </li>
  )
}

type WeeklyGoalSectionProps = {
  householdId: string
  weekStart: string
  goal: { id: string; target_points: number } | null
  isLoading: boolean
  isError: boolean
  progress: ReturnType<typeof goalProgress>
  isDesktop: boolean
}

function WeeklyGoalSection({
  householdId,
  weekStart,
  goal,
  isLoading,
  isError,
  progress,
  isDesktop,
}: WeeklyGoalSectionProps) {
  const [isEditing, setIsEditing] = useState(false)

  if (isError) {
    return (
      <section className="week-section" aria-label="Cel tygodniowy">
        <header className="week-section-head">
          <Target aria-hidden="true" />
          <h2>Cel tygodniowy</h2>
        </header>
        <p className="form-error">Nie udało się pobrać celu tygodnia.</p>
      </section>
    )
  }

  if (isLoading) {
    return (
      <section className="week-section" aria-label="Cel tygodniowy">
        <header className="week-section-head">
          <Target aria-hidden="true" />
          <h2>Cel tygodniowy</h2>
        </header>
        <p className="catalog-status">Ładowanie celu…</p>
      </section>
    )
  }

  if (!goal) {
    return (
      <section className="week-section" aria-label="Cel tygodniowy">
        <header className="week-section-head">
          <Target aria-hidden="true" />
          <h2>Cel tygodniowy</h2>
        </header>
        <article className="info-card history-empty week-goal-empty">
          <Target aria-hidden="true" />
          <h3>Nie ustawiono celu na ten tydzień</h3>
          <p>Ustaw cel punktowy, żeby śledzić postęp gospodarstwa.</p>
          <button
            className="text-button"
            type="button"
            onClick={() => setIsEditing(true)}
          >
            Ustaw cel →
          </button>
        </article>
        {isEditing ? (
          <GoalEditor
            householdId={householdId}
            weekStart={weekStart}
            initialTarget=""
            isDesktop={isDesktop}
            onClose={() => setIsEditing(false)}
          />
        ) : null}
      </section>
    )
  }

  return (
    <section className="week-section" aria-label="Cel tygodniowy">
      <header className="week-section-head">
        <Target aria-hidden="true" />
        <h2>Cel tygodniowy</h2>
      </header>
      <article className="goal-card">
        <div className="goal-headline">
          <p className="goal-target">Cel: {formatPoints(goal.target_points)} pkt</p>
          <button
            className="text-button"
            type="button"
            onClick={() => setIsEditing(true)}
          >
            Zmień cel
          </button>
        </div>
        <div className="goal-progress">
          <div
            className="goal-progress-bar"
            style={{ width: `${Math.min(100, progress.percent)}%` }}
            aria-hidden="true"
          />
        </div>
        <ul className="goal-stats">
          <li>
            <span className="goal-stat-label">Aktualnie</span>
            <span className="goal-stat-value">
              {formatPoints(progress.currentPoints)} pkt
            </span>
          </li>
          <li>
            <span className="goal-stat-label">Realizacja</span>
            <span className="goal-stat-value">
              {Math.round(progress.percent)}%
            </span>
          </li>
          {progress.reached ? (
            <li>
              <span className="goal-stat-label">Ponad cel</span>
              <span className="goal-stat-value">
                +{formatPoints(progress.surplus)} pkt
              </span>
            </li>
          ) : (
            <li>
              <span className="goal-stat-label">Brakuje</span>
              <span className="goal-stat-value">
                {formatPoints(progress.remaining)} pkt
              </span>
            </li>
          )}
        </ul>
      </article>
      {isEditing ? (
        <GoalEditor
          householdId={householdId}
          weekStart={weekStart}
          initialTarget={String(goal.target_points)}
          isDesktop={isDesktop}
          onClose={() => setIsEditing(false)}
        />
      ) : null}
    </section>
  )
}

type GoalEditorProps = {
  householdId: string
  weekStart: string
  initialTarget: string
  isDesktop: boolean
  onClose: () => void
}

function GoalEditor({
  householdId,
  weekStart,
  initialTarget,
  isDesktop,
  onClose,
}: GoalEditorProps) {
  const upsert = useUpsertWeeklyGoal(householdId)
  const [value, setValue] = useState(initialTarget)
  const [error, setError] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = value.trim().replace(',', '.')
    const parsed = Number(trimmed)
    if (!trimmed || !Number.isFinite(parsed) || parsed <= 0) {
      setError('Podaj liczbę punktów większą niż 0.')
      return
    }
    try {
      await upsert.mutateAsync({ week_start: weekStart, target_points: parsed })
      onClose()
    } catch {
      setError('Nie udało się zapisać celu. Spróbuj jeszcze raz.')
    }
  }

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className={`sheet-panel confirm-dialog ${isDesktop ? 'is-desktop' : ''}`}
        role="document"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sheet-header">
          <div>
            <p className="section-label">Cel tygodniowy</p>
            <h2>{initialTarget ? 'Zmień cel tygodnia' : 'Ustaw cel tygodnia'}</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Zamknij"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        </header>
        <form className="sheet-body" onSubmit={handleSubmit}>
          <label className="goal-input">
            <span>Liczba punktów (np. 10, 15, 20, 30)</span>
            <input
              inputMode="decimal"
              placeholder="30"
              required
              type="text"
              value={value}
              onChange={(event) => {
                setValue(event.target.value)
                setError('')
              }}
            />
          </label>
          {error ? <p className="form-error">{error}</p> : null}
          <div className="sheet-actions">
            <button className="text-button" type="button" onClick={onClose}>
              Anuluj
            </button>
            <button className="primary-button" disabled={upsert.isPending} type="submit">
              {upsert.isPending ? 'Zapisywanie…' : 'Zapisz cel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
