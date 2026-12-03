import { decimalInput, parseDecimal } from '../../lib/decimal'
import { categoryName } from '../../lib/tasks'
import { useTranslation } from 'react-i18next'
import { useRef, useState, type FormEvent } from 'react'
import { WeekPicker } from './WeekPicker'
import { monday, range } from '../../lib/calendar'
import { Dialog } from '../../components/ui/Dialog'
import { TaskRow, QueryState, CoverageSelection } from '../../components/ui/JournalRows'
import { useToast } from '../../lib/toast'
import { useCompleteTask } from '../../lib/useCompleteTask'
import { rankCatalog } from '../../lib/taskSearch'
import { errorMessage } from '../../lib/api'
import { useCorrectTaskLog, type TaskLog, type TaskLogInput } from '../../lib/taskLogs'
import { useCategories, useRooms, useTasks } from '../../lib/tasks'
import { formatPoints, useScores } from '../../lib/weekScore'
import { useRecommendations } from '../../lib/recommendations'

export function CompletionSheet({
  householdId,
  entry,
  request,
  onClose,
}: {
  householdId: string
  entry?: TaskLog
  request?: { id: string; task: string; text: string }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const notify = useToast()
  const nameInput = useRef<HTMLInputElement>(null)
  const [oneOff, setOneOff] = useState(Boolean(entry && !entry.task))
  const [date, setDate] = useState(entry?.completed_at ?? '')
  const [week, setWeek] = useState(
    entry && entry.week_start !== monday(entry.completed_at) ? entry.week_start : '',
  )
  const [name, setName] = useState(entry?.task_name_snapshot ?? '')
  const [points, setPoints] = useState(() => entry ? decimalInput(entry.points_snapshot) : '')
  const [catalogNote, setCatalogNote] = useState('')
  const [note, setNote] = useState(entry?.note ?? '')
  const previous = entry?.expand?.task?.expand
  const [category, setCategory] = useState(previous?.category?.id ?? '')
  const [room, setRoom] = useState(previous?.room?.id ?? '')
  const [search, setSearch] = useState('')
  const [omitted, setOmitted] = useState<string[]>([])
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
  const active = tasks.data?.filter((task) => task.is_active && !task.archived_at) ?? []
  const reminderCovers = active.find(task => task.id === request?.task)?.covers ?? []
  const activeById = new Map(active.map((task) => [task.id, task]))
  const suggested = (suggestions.data ?? []).flatMap(({ task }) => {
    const current = activeById.get(task.id)
    return current ? [current] : []
  })
  const matching = search.trim()
    ? rankCatalog(active, search)
    : (suggested.length ? suggested : active).slice(0, 4)
  const dirty =
    Boolean(catalogNote) || omitted.length > 0 ||
    name !== (entry?.task_name_snapshot ?? '') ||
    (entry ? parseDecimal(points) !== entry.points_snapshot : points !== '') ||
    note !== (entry?.note ?? '') ||
    category !== (previous?.category?.id ?? '') ||
    room !== (previous?.room?.id ?? '') ||
    date !== (entry?.completed_at ?? '') ||
    week !== (entry && entry.week_start !== monday(entry.completed_at) ? entry.week_start : '')
  const dates: TaskLogInput = { completed_at: date || undefined, week_start: week || undefined, note }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if ((!oneOff && !entry && !request) || busy || correct.isPending) return
    const input = { ...dates }
    const parsedPoints = parseDecimal(points)
    if (
      oneOff &&
      (!name.trim() ||
        !Number.isFinite(parsedPoints) || parsedPoints <= 0 || parsedPoints > 100)
    ) {
      const field = name.trim() ? 'points' : 'name'
      setFieldError(field)
      event.currentTarget.querySelector<HTMLInputElement>('input[name="' + field + '"]')?.focus()
      return
    }
    if (oneOff)
      Object.assign(input, { name: name.trim(), points: parsedPoints, category, room })
    setError('')
    if (!entry) {
      const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
      const keepOpen = submitter?.value === 'continue'
      if (await save(request ? { ...input, task: request.task, reminder: request.id, covered_tasks: reminderCovers.length ? reminderCovers.filter(child => !omitted.includes(child.id)).map(child => child.id) : undefined } : input)) {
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
      notify({ text: t('completion.corrected') })
      onClose()
    } catch (failure) {
      setError(errorMessage(failure, t('completion.updateFailed')))
    }
  }
  return (
    <Dialog
      title={entry ? t('completion.editCompletion') : t('navigation.addCompletion')}
      finishLabel={!entry && !oneOff && !request ? t('tokens.done') : undefined}
      compact={!entry && !oneOff}
      dirty={dirty}
      pending={busy || correct.isPending}
      onClose={onClose}
    >
      <form className="sheet-body completion-body" onChange={() => setFieldError('')} onSubmit={submit}>
        {!entry && !request && (
          <div className="segments">
            {[t('completion.fromCatalog'), t('completion.oneOff')].map((label, index) => (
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
        {!oneOff && !entry && !request && Boolean(date || week || catalogNote) && (
          <p className="completion-context">
            {selectedDate === today || !selectedDate ? t('date.today') : selectedDate}
            {' · '}{week ? range(week) : t('completion.dateWeek')}
            {catalogNote && ' · ' + t('completion.noteAttached')}
          </p>
        )}
        {request && <><strong>{request.text}</strong><CoverageSelection covers={reminderCovers} omitted={omitted} onChange={setOmitted} /></>}
        {entry?.task && (
          <strong>
            {entry.task_name_snapshot} · {formatPoints(entry.points_snapshot)} {' ' + t('common.pointUnit')}
          </strong>
        )}
        {oneOff ? (
          <>
            <label>
              {t('common.name')}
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
                {t('completion.requiredName')}
              </p>
            )}
            <label>
              {t('common.points')}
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
                {t('completion.positivePoints')}
              </p>
            )}
          </>
        ) : (
          !entry && !request && (
            <label>
              {t('completion.searchTask')}
              <input
                data-initial-focus="true"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          )
        )}
        {!oneOff && !entry && !request && (
          <>
            {tasks.isPending || (tasks.isError && !tasks.data) ? (
              <QueryState failed={tasks.isError} retry={tasks.refetch} />
            ) : matching.length ? (
              <ul>
                {matching.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    onSave={async (covered_tasks) => {
                      const saved = await save({ ...dates, note: catalogNote, task: task.id, covered_tasks })
                      if (saved) setCatalogNote('')
                      return saved
                    }}
                  />
                ))}
              </ul>
            ) : (
              <div>
                <p>{t(active.length ? 'completion.noMatchingTasks' : 'catalog.emptyTasks')}</p>
                {search.trim() && (
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      if (!name) setName(search.trim())
                      setOneOff(true)
                    }}
                  >
                    {t('completion.addOneOff')}
                  </button>
                )}
              </div>
            )}
          </>
        )}
        <details open={entry ? true : undefined}>
          <summary>
            {!selectedDate || selectedDate === today ? t('date.today') : selectedDate} ·{' '}
            {week
              ? range(week)
              : selectedDate && today && monday(selectedDate) === monday(today)
                ? t('completion.currentWeek')
                : t('completion.dateWeek')}{' '}
            <b>{t('common.change')}</b>
          </summary>
          <label>
            {t('completion.date')}
            <input type="date" value={selectedDate ?? ''} onChange={(e) => setDate(e.target.value)} />
          </label>
          <WeekPicker date={selectedDate} value={week} onChange={setWeek} />
        </details>
        <details open={entry ? true : undefined}>
          <summary>{t('completion.details')}</summary>
          {oneOff && (
            <>
              <label>
                {t('common.category')}
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">{t('completion.defaultOther')}</option>
                  {previous?.category &&
                    !categories.data?.some((item) => item.id === previous.category?.id) && (
                      <option value={previous.category.id}>{previous.category.name}</option>
                    )}
                  {categories.data?.map((item) => (
                    <option key={item.id} value={item.id}>
                      {categoryName(item)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('common.room')}
                <select value={room} onChange={(e) => setRoom(e.target.value)}>
                  <option value="">{t('common.noRoom')}</option>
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
            {t('common.note')}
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
        {request && selectedDate && today && selectedDate > today && <p role="status">{t('errors.reminder_actual_required')}</p>}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {(oneOff || entry || request) && (
          <div className="sheet-actions">
            <button className="primary-button" disabled={busy || correct.isPending || Boolean(request && selectedDate && today && selectedDate > today)}>
              {busy || correct.isPending ? t('common.saving') : entry ? t('common.saveChanges') : t('completion.saveCompletion')}
            </button>
            {oneOff && !entry && (
              <button type="submit" value="continue" disabled={busy}>
                {t('completion.saveAnother')}
              </button>
            )}
          </div>
        )}
      </form>
    </Dialog>
  )
}
