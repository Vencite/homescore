import { useState, type FormEvent } from 'react'
import { Dialog } from '../../components/ui/Dialog'
import { errorMessage } from '../../lib/api'
import { useUpsertWeeklyGoal } from '../../lib/weeklyGoals'

export function WeeklyGoalSection({ weekStart, target }: { weekStart: string; target: number | null }) {
  const [editing, setEditing] = useState(false)
  return <><button onClick={() => setEditing(true)}>Zmień cel</button>
    {editing && <GoalEditor weekStart={weekStart} initialTarget={String(target ?? '')} onClose={() => setEditing(false)}/>}</>
}

function GoalEditor({ weekStart, initialTarget, onClose }: { weekStart: string; initialTarget: string; onClose: () => void }) {
  const upsert = useUpsertWeeklyGoal()
  const [value, setValue] = useState(initialTarget)
  const [error, setError] = useState('')

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = value.trim().replace(',', '.')
    const parsed = Number(trimmed)
    if (!trimmed || !Number.isFinite(parsed) || parsed < 0) {
      setError('Podaj liczbę punktów nieujemną.')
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
    <Dialog title="Zmień cel tygodnia" dirty={initialTarget !== value} pending={upsert.isPending} onClose={onClose}>
        <form className="sheet-body" onSubmit={handleSubmit}>
          <label className="goal-input">
            <span>Punkty na osobę</span>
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
              {upsert.isPending ? 'Zapisywanie…' : 'Zapisz cel'}
            </button>
          </div>
        </form>
    </Dialog>
  )
}
