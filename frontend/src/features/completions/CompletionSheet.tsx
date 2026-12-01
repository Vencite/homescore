import { useRef, useState, type FormEvent } from 'react'
import { WeekPicker } from './WeekPicker'
import { monday, range } from '../../lib/calendar'
import { Dialog } from '../../components/ui/Dialog'
import { TaskRow, QueryState } from '../../components/ui/JournalRows'
import { Feedback } from '../../components/ui/Feedback'
import { useCompleteTask } from '../../lib/useCompleteTask'
import { matchesTask } from '../../lib/taskSearch'
import { errorMessage } from '../../lib/api'
import { useCorrectTaskLog, type TaskLog, type TaskLogInput } from '../../lib/taskLogs'
import { useCategories, useRooms, useTasks } from '../../lib/tasks'
import { formatPoints, useScores } from '../../lib/weekScore'
import { useRecommendations } from '../../lib/recommendations'

export function CompletionSheet({
  householdId,
  entry,
  onClose,
}: {
  householdId: string
  entry?: TaskLog
  onClose: () => void
}) {
  const nameInput = useRef<HTMLInputElement>(null)
  const [oneOff, setOneOff] = useState(Boolean(entry && !entry.task))
  const [date, setDate] = useState(entry?.completed_at ?? '')
  const [week, setWeek] = useState(
    entry && entry.week_start !== monday(entry.completed_at) ? entry.week_start : '',
  )
  const [name, setName] = useState(entry?.task_name_snapshot ?? '')
  const [points, setPoints] = useState(String(entry?.points_snapshot ?? ''))
  const [catalogNote, setCatalogNote] = useState('')
  const [note, setNote] = useState(entry?.note ?? '')
  const previous = entry?.expand?.task?.expand
  const [category, setCategory] = useState(previous?.category?.id ?? '')
  const [room, setRoom] = useState(previous?.room?.id ?? '')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState('')
  const correct = useCorrectTaskLog()
  const { save, busy } = useCompleteTask()
  const tasks = useTasks(householdId)
  const suggestions = useRecommendations('')
  const rooms = useRooms(householdId)
  const categories = useCategories(householdId)
  const today = useScores().data?.today
  const selectedDate = date || today
  const matching = search.trim()
    ? tasks.data?.filter((task) => matchesTask(task, search))
    : (suggestions.data?.length ? suggestions.data.map((item) => item.task) : tasks.data)?.slice(0, 4)
  const dirty =
    Boolean(catalogNote) ||
    name !== (entry?.task_name_snapshot ?? '') ||
    points !== String(entry?.points_snapshot ?? '') ||
    note !== (entry?.note ?? '') ||
    category !== (previous?.category?.id ?? '') ||
    room !== (previous?.room?.id ?? '') ||
    date !== (entry?.completed_at ?? '') ||
    week !== (entry && entry.week_start !== monday(entry.completed_at) ? entry.week_start : '')
  const dates: TaskLogInput = { completed_at: date || undefined, week_start: week || undefined, note }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if ((!oneOff && !entry) || busy || correct.isPending) return
    const input = { ...dates }
    if (
      oneOff &&
      (!name.trim() ||
        !Number.isFinite(Number(points.replace(',', '.'))) ||
        Number(points.replace(',', '.')) <= 0)
    ) {
      const field = name.trim() ? 'points' : 'name'
      setFieldError(field)
      event.currentTarget.querySelector<HTMLInputElement>('input[name="' + field + '"]')?.focus()
      return
    }
    if (oneOff)
      Object.assign(input, { name: name.trim(), points: Number(points.replace(',', '.')), category, room })
    setError('')
    if (!entry) {
      const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
      const keepOpen = submitter?.value === 'continue'
      if (await save(input)) {
        if (!keepOpen) onClose()
        else {
          setName('')
          setPoints('')
          setNote('')
          nameInput.current?.focus()
        }
      }
      return
    }
    try {
      await correct.mutateAsync({ id: entry.id, input })
      onClose()
    } catch (failure) {
      setError(errorMessage(failure, 'Nie udało się poprawić wykonania.'))
    }
  }
  return (
    <Dialog
      title={entry ? 'Popraw wykonanie' : 'Dodaj wykonanie'}
      finishLabel={!entry && !oneOff ? 'Gotowe' : undefined}
      dirty={dirty}
      pending={busy || correct.isPending}
      onClose={onClose}
    >
      <form className="sheet-body" onChange={() => setFieldError('')} onSubmit={submit}>
        {!entry && (
          <div className="segments">
            {['Z katalogu', 'Jednorazowe'].map((label, index) => (
              <button
                type="button"
                key={label}
                aria-pressed={oneOff === Boolean(index)}
                onClick={() => setOneOff(Boolean(index))}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {entry?.task && (
          <strong>
            {entry.task_name_snapshot} · {formatPoints(entry.points_snapshot)} pkt
          </strong>
        )}
        {oneOff ? (
          <>
            <label>
              Nazwa
              <input
                ref={nameInput}
                name="name"
                aria-invalid={fieldError === 'name'}
                aria-describedby={fieldError === 'name' ? 'missing-name' : undefined}
                required
                maxLength={160}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {fieldError === 'name' && (
              <p id="missing-name" className="field-error">
                Podaj nazwę.
              </p>
            )}
            <label>
              Punkty
              <input
                name="points"
                aria-invalid={fieldError === 'points'}
                aria-describedby={fieldError === 'points' ? 'invalid-points' : undefined}
                required
                inputMode="decimal"
                pattern="[0-9]+([.,][0-9]+)?"
                value={points}
                onChange={(e) => setPoints(e.target.value)}
              />
            </label>
            {fieldError === 'points' && (
              <p id="invalid-points" className="field-error">
                Podaj dodatnią liczbę punktów.
              </p>
            )}
          </>
        ) : (
          !entry && (
            <label>
              Szukaj zadania
              <input
                data-initial-focus="true"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          )
        )}
        <details open={entry ? true : undefined}>
          <summary>
            {!selectedDate || selectedDate === today ? 'Dzisiaj' : selectedDate} ·{' '}
            {week
              ? range(week)
              : selectedDate && today && monday(selectedDate) === monday(today)
                ? 'bieżący tydzień'
                : 'tydzień według daty'}{' '}
            <b>Zmień</b>
          </summary>
          <label>
            Data wykonania
            <input type="date" value={selectedDate ?? ''} onChange={(e) => setDate(e.target.value)} />
          </label>
          <WeekPicker date={selectedDate} value={week} onChange={setWeek} />
        </details>
        <details open={entry ? true : undefined}>
          <summary>Dodatkowe informacje</summary>
          {oneOff && (
            <>
              <label>
                Kategoria
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">Inne (domyślnie)</option>
                  {previous?.category &&
                    !categories.data?.some((item) => item.id === previous.category?.id) && (
                      <option value={previous.category.id}>{previous.category.name}</option>
                    )}
                  {categories.data?.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Pomieszczenie
                <select value={room} onChange={(e) => setRoom(e.target.value)}>
                  <option value="">Bez pomieszczenia</option>
                  {previous?.room && !rooms.data?.some((item) => item.id === previous.room?.id) && (
                    <option value={previous.room.id}>{previous.room.name}</option>
                  )}
                  {rooms.data?.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label>
            Notatka
            <textarea
              maxLength={2000}
              value={oneOff || entry ? note : catalogNote}
              onChange={(e) => {
                if (oneOff || entry) setNote(e.target.value)
                else setCatalogNote(e.target.value)
              }}
            />
          </label>
        </details>
        {!oneOff && !entry && (
          <>
            {!tasks.isSuccess ? (
              <QueryState failed={tasks.isError} retry={tasks.refetch} />
            ) : matching?.length ? (
              <ul>
                {matching.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    onSave={async () => {
                      const saved = await save({ ...dates, note: catalogNote, task: task.id })
                      if (saved) setCatalogNote('')
                      return saved
                    }}
                  />
                ))}
              </ul>
            ) : (
              <p>Brak pasujących zadań.</p>
            )}
            <button
              type="button"
              className="link"
              onClick={() => {
                if (!name) setName(search)
                setOneOff(true)
              }}
            >
              Dodaj jednorazowe
            </button>
          </>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {(oneOff || entry) && (
          <div className="sheet-actions">
            <button className="primary-button" disabled={busy || correct.isPending}>
              {busy || correct.isPending ? 'Zapisywanie…' : entry ? 'Zapisz zmiany' : 'Zapisz wykonanie'}
            </button>
            {oneOff && !entry && (
              <button type="submit" value="continue" disabled={busy}>
                Zapisz i dodaj kolejne
              </button>
            )}
          </div>
        )}
      </form>
      <Feedback />
    </Dialog>
  )
}
