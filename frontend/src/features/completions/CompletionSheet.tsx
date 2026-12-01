import { WeekPicker } from './WeekPicker'
import { matchesTask } from '../../lib/taskSearch'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { errorMessage } from '../../lib/api'
import { useCorrectTaskLog, useCreateTaskLog, type TaskLog, type TaskLogInput } from '../../lib/taskLogs'
import { useCategories, useRooms, useTasks } from '../../lib/tasks'
import { formatPoints, useScores } from '../../lib/weekScore'
import './completions.css'

export function CompletionSheet({ householdId, entry, onClose }: {
  householdId: string
  entry?: TaskLog
  onClose: () => void
}) {
  const [oneOff, setOneOff] = useState(!entry?.task && Boolean(entry))
  const [date, setDate] = useState(entry?.completed_at ?? '')
  const [week, setWeek] = useState(entry?.week_start ?? '')
  const [search, setSearch] = useState('')
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const saving = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const create = useCreateTaskLog()
  const correct = useCorrectTaskLog()
  const tasks = useTasks(householdId)
  const rooms = useRooms(householdId)
  const categories = useCategories(householdId)
  const calendar = useScores()
  const today = calendar.data?.today
  const previousCategory = entry?.expand?.task?.expand?.category
  const previousRoom = entry?.expand?.task?.expand?.room
  const [selectedCategory, setSelectedCategory] = useState(previousCategory?.id ?? '')
  const [selectedRoom, setSelectedRoom] = useState(previousRoom?.id ?? '')
  const matching = (tasks.data ?? []).filter((task) => matchesTask(task, search))

  useEffect(() => { dialog.current?.showModal() }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current) return
    const form = new FormData(event.currentTarget)
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    const task = button?.value
    if (!entry && !oneOff && !task) return
    const value = (key: string) => String(form.get(key) ?? '')
    const input: TaskLogInput = {
      completed_at: date || undefined,
      week_start: week || undefined,
      note: value('note'),
    }
    if (!entry && task) input.task = task
    if (oneOff) {
      input.name = value('name')
      input.points = Number(value('points').replace(',', '.'))
      if (!Number.isFinite(input.points) || input.points <= 0) {
        setError('Podaj dodatnią liczbę punktów.')
        return
      }
      input.category = selectedCategory
      input.room = selectedRoom
    }
    saving.current = true
    setPending(true)
    setFeedback('')
    setError('')
    try {
      if (entry) {
        await correct.mutateAsync({ id: entry.id, input })
        onClose()
      } else {
        const saved = await create.mutateAsync(input)
        setFeedback(`Zapisano: ${saved.task_name_snapshot}`)
      }
    } catch (failure) {
      setError(errorMessage(failure, 'Nie udało się zapisać wykonania.'))
    } finally {
      saving.current = false
      setPending(false)
    }
  }

  return (
    <dialog ref={dialog} className="sheet-panel completion-sheet" onClose={onClose} aria-labelledby="completion-title">
      <header className="sheet-header">
        <h2 id="completion-title">{entry ? 'Popraw wykonanie' : 'Dodaj wykonanie'}</h2>
        <button type="button" className="text-button" onClick={onClose}>Zamknij</button>
      </header>
      <form className="sheet-body task-form" onSubmit={(event) => void submit(event)}>
        {!entry && (
          <div className="completion-actions">
            <button type="button" className="text-button" aria-pressed={!oneOff} onClick={() => setOneOff(false)}>Z katalogu</button>
            <button type="button" className="text-button" aria-pressed={oneOff} onClick={() => setOneOff(true)}>Jednorazowe</button>
          </div>
        )}
        {entry?.task && <p>{entry.task_name_snapshot} · {formatPoints(entry.points_snapshot)} pkt</p>}
        {oneOff && <>
          <label className="field">Nazwa<input name="name" required maxLength={160} defaultValue={entry?.task_name_snapshot} /></label>
          <label className="field">Punkty<input name="points" inputMode="decimal" required defaultValue={entry?.points_snapshot} /></label>
        </>}
        {!entry && !oneOff && (
          <label className="field">Szukaj zadania<input value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        )}
        <details open={entry ? true : undefined}>
          <summary>Szczegóły wykonania</summary>
          <div className="completion-details">
            <label className="field">Data wykonania<input name="date" type="date" value={date || today || ''} onChange={(event) => setDate(event.target.value)} /></label>
            <WeekPicker date={date || today} value={week} onChange={setWeek} />
            {oneOff && <>
              <label className="field">Kategoria<select name="category" value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}><option value="">Inne (domyślnie)</option>{previousCategory && !categories.data?.some(({ id }) => id === previousCategory.id) && <option value={previousCategory.id}>{previousCategory.name}</option>}{categories.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
              <label className="field">Pomieszczenie<select name="room" value={selectedRoom} onChange={(event) => setSelectedRoom(event.target.value)}><option value="">Bez pomieszczenia</option>{previousRoom && !rooms.data?.some(({ id }) => id === previousRoom.id) && <option value={previousRoom.id}>{previousRoom.name}</option>}{rooms.data?.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label>
            </>}
            <label className="field">Notatka<textarea name="note" maxLength={2000} defaultValue={entry?.note} /></label>
          </div>
        </details>
        {feedback && <p role="status">{feedback}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {entry || oneOff ? <button className="primary-button" disabled={pending}>Zapisz</button> : (
          <ul className="completion-choices">
            {matching.map((task) => (
              <li key={task.id}>
                <button className="text-button" type="submit" value={task.id} disabled={pending}>
                  {task.name} <span>{formatPoints(task.points)} pkt</span>
                </button>
              </li>
            ))}
            {!matching.length && <li>{tasks.isError ? 'Nie udało się pobrać zadań.' : tasks.isLoading ? 'Ładowanie…' : 'Brak pasujących zadań.'}</li>}
          </ul>
        )}
      </form>
    </dialog>
  )
}
