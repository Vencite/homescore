import { Target } from 'lucide-react'
import { formatPoints, type GoalProgress } from '../../lib/weekScore'

interface Props {
  progress: GoalProgress
  hasGoal: boolean
  onSetGoal: () => void
  onMore: () => void
}

export function WeeklyGoalWidget({ progress, hasGoal, onSetGoal, onMore }: Props) {
  return (
    <section className="dashboard-widget">
      <header className="widget-head">
        <Target aria-hidden="true" />
        <h2>Cel tygodniowy</h2>
      </header>
      {hasGoal ? (
        <>
          <p className="widget-goal-points">
            {formatPoints(progress.currentPoints)} / {formatPoints(progress.targetPoints)} pkt
          </p>
          <div className="goal-progress">
            <div
              className="goal-progress-bar"
              style={{ width: `${Math.min(100, progress.percent)}%` }}
              aria-hidden="true"
            />
          </div>
          <p className="widget-goal-meta">
            {progress.reached
              ? `Cel osiągnięty (+${formatPoints(progress.surplus)} pkt)`
              : `Brakuje ${formatPoints(progress.remaining)} pkt`}
          </p>
          <button type="button" className="text-button widget-link" onClick={onMore}>
            Szczegóły tygodnia →
          </button>
        </>
      ) : (
        <>
          <p className="widget-empty">Nie ustawiono celu na ten tydzień.</p>
          <button type="button" className="primary-button widget-cta" onClick={onSetGoal}>
            Ustaw cel
          </button>
        </>
      )}
    </section>
  )
}
