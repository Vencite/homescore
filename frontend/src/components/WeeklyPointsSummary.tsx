import type { WeeklyGoal } from '../lib/weeklyGoals'
import type { TaskLog, HouseholdMemberUser } from '../lib/taskLogs'
import { sumPoints, scorePerUser, goalProgress, formatPoints } from '../lib/weekScore'

interface WeeklyPointsSummaryProps {
  goal: WeeklyGoal | undefined
  members: HouseholdMemberUser[]
  logsThisWeek: TaskLog[]
  userId: string
  onNavigate: (path: string) => void
}

export function WeeklyPointsSummary({
  goal,
  members,
  logsThisWeek,
  userId,
  onNavigate,
}: WeeklyPointsSummaryProps) {
  const current = sumPoints(logsThisWeek)
  const target = goal?.target_points ?? 0
  const progress = goalProgress(current, target)
  const memberScores = scorePerUser(logsThisWeek, members)

  return (
    <section className="weekly-summary">
      <div className="weekly-summary-goal">
        {goal ? (
          <>
            <div className="weekly-summary-head">
              <span className="section-label">Cel tygodniowy</span>
              <span className="weekly-summary-total">
                {formatPoints(current)} / {formatPoints(target)} pkt
              </span>
            </div>
            <div
              className="progress-bar"
              role="progressbar"
              aria-valuenow={Math.round(progress.percent)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="progress-bar-fill" style={{ width: `${progress.percent}%` }} />
            </div>
            {progress.reached ? (
              <p className="weekly-summary-hint weekly-summary-hint--ok">
                Cel osiągnięty! +{formatPoints(progress.surplus)} pkt nad celem
              </p>
            ) : (
              <p className="weekly-summary-hint">
                Brakuje {formatPoints(progress.remaining)} pkt do celu
              </p>
            )}
          </>
        ) : (
          <div className="weekly-summary-nogoal">
            <p className="weekly-summary-hint">Nie ustawiono celu na ten tydzień.</p>
            <button type="button" className="text-button" onClick={() => onNavigate('/tydzien')}>
              Ustaw cel →
            </button>
          </div>
        )}
      </div>

      {memberScores.length > 0 && (
        <ul className="weekly-members">
          {memberScores.map((s) => (
            <li key={s.userId} className="weekly-member">
              <span className="weekly-member-name">{s.userId === userId ? 'Ty' : s.userName}</span>
              <span className="weekly-member-score">{formatPoints(s.points)} pkt</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
