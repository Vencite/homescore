import { CalendarDays, Search, StickyNote } from 'lucide-react'
import { AvatarSelector } from '../../components/ui/AvatarSelector'
import { decimalInput, parseDecimal } from '../../lib/decimal'
import { categoryName } from '../../lib/tasks'
import { useTranslation } from 'react-i18next'
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { WeekPicker } from './WeekPicker'
import { displayDate, monday, range } from '../../lib/calendar'
import { Dialog } from '../../components/ui/Dialog'
import { TaskRow, QueryState, CoverageSelection } from '../../components/ui/JournalRows'
import { useToast } from '../../lib/toast'
import { useCompleteTask } from '../../lib/useCompleteTask'
import { rankCatalog } from '../../lib/taskSearch'
import { errorMessage } from '../../lib/api'
import { useCorrectTaskLog, useHouseholdMembers, type TaskLog, type TaskLogInput } from '../../lib/taskLogs'
import { useCategories, useRooms, useTasks, type Task } from '../../lib/tasks'
import { formatPoints, useScores } from '../../lib/weekScore'
import { useRecommendations } from '../../lib/recommendations'

export function CompletionSheet({
  householdId,
  entry,
  request,
  forMember,
  onClose,
}: {
  householdId: string
  entry?: TaskLog
  forMember?: { task: Task; actor: string }
  request?: { id: string; task: string; text: string }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const notify = useToast()
  const formId = useId()
  const nameInput = useRef<HTMLInputElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const prefillName = useRef(false)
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
  const [recipient, setRecipient] = useState('')
  const [options, setOptions] = useState<'date' | 'note' | ''>('')
  const newSelfCompletion = !entry && !request && !forMember
  useLayoutEffect(() => {
    if (oneOff && prefillName.current) {
      prefillName.current = false
      nameInput.current?.focus({ preventScroll: true })
    }
  }, [oneOff])
  const members = useHouseholdMembers(forMember ? householdId : '')
  const eligible = members.data?.filter(member => member.active && member.user !== forMember?.actor) ?? []
  const recipientReady = eligible.some(member => member.user === recipient)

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
  const selectedTask = forMember?.task ?? active.find(task => task.id === request?.task)
  const covers = selectedTask?.covers ?? []
  const activeById = new Map(active.map((task) => [task.id, task]))
  const suggested = (suggestions.data ?? []).flatMap(({ task }) => {
    const current = activeById.get(task.id)
    return current ? [current] : []
  })
  const matching = search.trim()
    ? rankCatalog(active, search)
    : (suggested.length ? suggested : active).slice(0, 4)
  const dirty =
    Boolean(catalogNote || recipient) || omitted.length > 0 ||
    name !== (entry?.task_name_snapshot ?? '') ||
    (entry ? parseDecimal(points) !== entry.points_snapshot : points !== '') ||
    note !== (entry?.note ?? '') ||
    category !== (previous?.category?.id ?? '') ||
    room !== (previous?.room?.id ?? '') ||
    date !== (entry?.completed_at ?? '') ||
    week !== (entry && entry.week_start !== monday(entry.completed_at) ? entry.week_start : '')
  const activeNote = oneOff || entry || request || forMember ? note : catalogNote
  const dates: TaskLogInput = { completed_at: date || undefined, week_start: week || undefined, note }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if ((!oneOff && !entry && !request && !forMember) || (forMember && !recipientReady) || busy || correct.isPending) return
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
      if (request || forMember) {
        input.task = forMember?.task.id ?? request?.task
        input.reminder = request?.id
        input.recipient = forMember ? recipient : undefined
        input.covered_tasks = covers.length ? covers.filter(child => !omitted.includes(child.id)).map(child => child.id) : undefined
      }
      if (await save(input)) {
        if (!keepOpen) onClose()
        else {
          setName('')
          setPoints('')
          setNote('')
          nameInput.current?.focus({ preventScroll: true })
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
      title={t(entry ? 'completion.editCompletion' : forMember ? 'completion.forMember' : 'navigation.addCompletion')}
      footer={oneOff || entry || request || forMember ? () => <>
        <button type="submit" form={formId} className="primary-button"
          disabled={busy || correct.isPending || Boolean(forMember && !recipientReady) || Boolean(request && selectedDate && today && selectedDate > today)}>
          {busy || correct.isPending ? t('common.saving') : entry ? t('common.saveChanges') : t('completion.saveCompletion')}
        </button>
        {oneOff && !entry && <button type="submit" form={formId} value="continue" disabled={busy}
          onMouseDown={event => event.preventDefault()}>{t('completion.saveAnother')}</button>}
      </> : undefined}
      compact={newSelfCompletion || (!entry && !oneOff)}
      focusField={newSelfCompletion}
      fullScreen={!entry}
      dirty={dirty}
      pending={busy || correct.isPending}
      onClose={onClose}
    >
      <form id={formId} className="sheet-body completion-body" onChange={() => setFieldError('')} onSubmit={submit}>
        {newSelfCompletion && <div className="segments segments-wide" role="group" aria-label={t('completion.mode')}>
          <button type="button" aria-pressed={!oneOff} onClick={() => setOneOff(false)}>{t('completion.fromCatalog')}</button>
          <button type="button" aria-pressed={oneOff} onClick={() => setOneOff(true)}>{t('completion.oneOffMode')}</button>
        </div>}
        {request && <><strong>{request.text}</strong><CoverageSelection covers={covers} omitted={omitted} onChange={setOmitted} /></>}
        {forMember && <>
          <strong>{forMember.task.name} · {formatPoints(forMember.task.points)} {t('common.pointUnit')}</strong>
          {members.isSuccess ? eligible.length ? <div className="field member-control">
            {t('completion.recipient')}
            <AvatarSelector members={eligible} value={recipient} onChange={setRecipient}
              label={t('completion.recipient')} empty={t('completion.chooseRecipient')} />
          </div> : <p>{t('completion.noRecipient')}</p> : <QueryState failed={members.isError} retry={members.refetch} />}
          <CoverageSelection covers={covers} omitted={omitted} onChange={setOmitted} />
        </>}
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
                data-initial-focus={newSelfCompletion}
                enterKeyHint="next"
                onKeyDown={event => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  event.currentTarget.form?.querySelector<HTMLInputElement>('input[name="points"]')?.focus()
                }}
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
                enterKeyHint="done"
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
          newSelfCompletion && (
            <label className="search-field">
              <Search aria-hidden="true" />
              <input
                aria-label={t('completion.searchTask')}
                placeholder={t('dashboard.search')}
                ref={searchInput}
                data-initial-focus="true"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          )
        )}
        {oneOff && <div className="field-pair">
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
        </div>}
        <div className="completion-options">
          <button type="button" aria-expanded={options === 'date'} onClick={() => setOptions(options === 'date' ? '' : 'date')}>
            <CalendarDays aria-hidden="true" />
            {t('completion.dateAction', { date: !selectedDate || selectedDate === today ? t('date.today') : displayDate(selectedDate) })}
          </button>
          <button type="button" aria-expanded={options === 'note'} onClick={() => setOptions(options === 'note' ? '' : 'note')}>
            <StickyNote aria-hidden="true" />{t(activeNote ? 'completion.noteAttached' : 'common.note')}
          </button>
        </div>
        {activeNote && options !== 'note' && <p className="completion-note">{activeNote}</p>}
        {week && <p className="completion-context">{t('completion.accountingWeek')} · {range(week)}</p>}
        {options === 'date' && <div className="field">
          <label>{t('completion.date')}<input type="date" value={selectedDate ?? ''} onChange={e => setDate(e.target.value)} /></label>
          <WeekPicker date={selectedDate} value={week} onChange={setWeek} />
        </div>}
        {options === 'note' && <label>
          {t('common.note')}
          <textarea maxLength={2000}
            value={activeNote}
            onChange={e => {
              if (oneOff || entry || request || forMember) setNote(e.target.value)
              else setCatalogNote(e.target.value)
            }} />
        </label>}
        {!oneOff && newSelfCompletion && (
          <>
            {tasks.isPending || (tasks.isError && !tasks.data) ? (
              <QueryState failed={tasks.isError} retry={tasks.refetch} />
            ) : matching.length ? (
              <ul>
                {matching.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    preserveFocus={() => document.activeElement === searchInput.current}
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
                      prefillName.current = true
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
        {request && selectedDate && today && selectedDate > today && <p role="status">{t('errors.reminder_actual_required')}</p>}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  )
}
