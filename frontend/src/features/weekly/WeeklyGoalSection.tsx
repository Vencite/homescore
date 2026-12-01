import { useState, type FormEvent } from 'react'
import { Target, X } from 'lucide-react'
import { formatPoints, type GoalProgress } from '../../lib/weekScore'
import { errorMessage } from '../../lib/api'
import { useUpsertWeeklyGoal } from '../../lib/weeklyGoals'

type WeeklyGoalSectionProps = {
  weekStart: string
  target: number | null
  progress: GoalProgress
  isDesktop: boolean
}

export function WeeklyGoalSection({
  weekStart,
  target,
  progress,
  isDesktop,
}: WeeklyGoalSectionProps) {
  const [isEditing, setIsEditing] = useState(false)

  if (target === null) {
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
          <p className="goal-target">Cel: {formatPoints(target)} pkt</p>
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
          weekStart={weekStart}
          initialTarget={String(target)}
          isDesktop={isDesktop}
          onClose={() => setIsEditing(false)}
        />
      ) : null}
    </section>
  )
}

type GoalEditorProps = {
  weekStart: string
  initialTarget: string
  isDesktop: boolean
  onClose: () => void
}

function GoalEditor({
  weekStart,
  initialTarget,
  isDesktop,
  onClose,
}: GoalEditorProps) {
  const upsert = useUpsertWeeklyGoal()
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
    } catch (error) {
      setError(errorMessage(error, 'Nie udało się zapisać celu.'))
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
