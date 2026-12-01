import { useEffect, useRef, useState, type FormEvent } from 'react'
import { errorMessage } from '../lib/api'
import { normalizeTaskName } from '../lib/taskSearch'
import { useCreateTask, useUpdateTask, type CadenceType, type Room, type Task, type TaskCategory } from '../lib/tasks'

interface Props {
  householdId: string
  task: Task | null
  tasks: Task[]
  rooms: Room[]
  categories: TaskCategory[]
  onClose: () => void
}

export function TaskFormSheet({ householdId, task, tasks, rooms, categories, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [cadence, setCadence] = useState<CadenceType>(task?.cadence_type ?? 'interval')
  const [name, setName] = useState(task?.name ?? '')
  const [error, setError] = useState('')
  const create = useCreateTask(householdId)
  const update = useUpdateTask(householdId)
  const duplicate = normalizeTaskName(name) !== normalizeTaskName(task?.name ?? '') &&
    tasks.some((other) => other.id !== task?.id && normalizeTaskName(other.name) === normalizeTaskName(name))

  useEffect(() => { dialog.current?.showModal() }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return setError('Podaj nazwę zadania.')
    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '')
    const points = Number(value('points'))
    if (!Number.isFinite(points) || points <= 0) return setError('Podaj dodatnią liczbę punktów.')
    const input = {
      name: name.trim(),
      category: value('category'),
      room: value('room'),
      points,
      cadence_type: cadence,
      interval_days: cadence === 'interval' ? Number(value('interval')) : 0,
      min_gap_days: Number(value('gap')),
      estimated_minutes: Number(value('minutes')),
      aliases: value('aliases').trim(),
      description: value('description').trim(),
      counts_toward_weekly_goal: form.has('counts'),
      is_active: task?.is_active ?? true,
    }
    setError('')
    try {
      if (task) await update.mutateAsync({ taskId: task.id, patch: input })
      else await create.mutateAsync(input)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure, 'Nie udało się zapisać zadania.'))
    }
  }

  return (
    <dialog ref={dialog} className="sheet-panel completion-sheet" onClose={onClose} aria-labelledby="task-form-title">
      <header className="sheet-header">
        <h2 id="task-form-title">{task ? 'Edytuj zadanie' : 'Dodaj zadanie'}</h2>
        <button type="button" className="text-button" onClick={onClose}>Zamknij</button>
      </header>
      <form className="sheet-body task-form" onSubmit={(event) => void save(event)}>
        <label className="field">Nazwa<input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></label>
        {duplicate && <p role="status">Zadanie o tej nazwie już istnieje.</p>}
        <label className="field">Punkty<input name="points" required type="number" step="any" min="0" max="100" defaultValue={task?.points ?? 1} /></label>
        <label className="field">Kategoria
          <select name="category" required defaultValue={task?.category ?? 'other'}>
            {task?.expand?.category && !categories.some(({ id }) => id === task.category) &&
              <option value={task.category}>{task.expand.category.name}</option>}
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="field">Częstotliwość
          <select value={cadence} onChange={(event) => setCadence(event.target.value as CadenceType)}>
            <option value="interval">Cyklicznie</option>
            <option value="on_demand">Według potrzeby</option>
          </select>
        </label>
        {cadence === 'interval' && <label className="field">Zalecany interwał (dni)
          <input name="interval" required type="number" min="1" max="36500" defaultValue={task?.interval_days || 7} />
        </label>}
        <details>
          <summary>Dodatkowe ustawienia</summary>
          <div className="completion-details">
            <label className="field">Pomieszczenie
              <select name="room" defaultValue={task?.room ?? ''}>
                <option value="">Bez pomieszczenia</option>
                {task?.expand?.room && !rooms.some(({ id }) => id === task.room) &&
                  <option value={task.room}>{task.expand.room.name}</option>}
                {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
              </select>
            </label>
            <label className="field">Szacowany czas (min)<input name="minutes" type="number" min="1" max="1440" defaultValue={task?.estimated_minutes || ''} /></label>
            <label className="field">Minimalny odstęp (dni)<input name="gap" type="number" min="1" max="36500" defaultValue={task?.min_gap_days || ''} /></label>
            <label className="field">Inne nazwy<input name="aliases" maxLength={300} defaultValue={task?.aliases} /></label>
            <label className="field">Notatka zadania<textarea name="description" maxLength={2000} defaultValue={task?.description} /></label>
            <label><input name="counts" type="checkbox" defaultChecked={task?.counts_toward_weekly_goal ?? true} /> Wliczaj do celu tygodniowego</label>
          </div>
        </details>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" disabled={create.isPending || update.isPending}>Zapisz</button>
      </form>
    </dialog>
  )
}
