import { useToast } from '../../lib/toast'
import { decimalInput, parseDecimal } from '../../lib/decimal'
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import { Dialog } from '../../components/ui/Dialog'
import { errorMessage } from '../../lib/api'
import { useUpsertWeeklyGoal } from '../../lib/weeklyGoals'

export function WeeklyGoalSection({ weekStart, target }: { weekStart: string; target: number | null }) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  return <><button onClick={() => setEditing(true)}>{t('weekly.changeGoal')}</button>
    {editing && <GoalEditor weekStart={weekStart} initialTarget={target == null ? '' : decimalInput(target)} onClose={() => setEditing(false)}/>}</>
}

function GoalEditor({ weekStart, initialTarget, onClose }: { weekStart: string; initialTarget: string; onClose: () => void }) {
  const { t } = useTranslation()
  const notify = useToast()
  const upsert = useUpsertWeeklyGoal()
  const [value, setValue] = useState(initialTarget)
  const [error, setError] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const parsed = parseDecimal(value)
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10000) {
      setError(t('weekly.nonnegative'))
      return
    }
    try {
      await upsert.mutateAsync({ week_start: weekStart, target_points: parsed })
      notify({ text: t('weekly.goalSaved') })
      onClose()
    } catch (error) {
      setError(errorMessage(error, t('weekly.saveGoalFailed')))
    }
  }

  return (
    <Dialog title={t('weekly.changeWeeklyGoal')} dirty={initialTarget !== value} pending={upsert.isPending} onClose={onClose}>
        <form className="sheet-body" onSubmit={handleSubmit}>
          <label className="goal-input">
            <span>{t('weekly.pointsPerPerson')}</span>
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

            <button className="primary-button" disabled={upsert.isPending} type="submit">
              {upsert.isPending ? t('common.saving') : t('weekly.saveGoal')}
            </button>
          </div>
        </form>
    </Dialog>
  )
}
