import { decimalInput, parseDecimal } from '../lib/decimal'
import { categoryName } from '../lib/tasks'
import { useTranslation } from 'react-i18next'
import { Field } from '../components/ui/Field'
import { useCallback, useRef, useState, type FormEvent } from 'react'
import { RefCreateSheet } from './RefCreateSheet'
import { Dialog } from '../components/ui/Dialog'
import { errorMessage } from '../lib/api'
import { useToast } from '../lib/toast'
import { normalizeTaskName } from '../lib/taskSearch'
import {
  useCreateTask,
  useUpdateTask,
  type CadenceType,
  type ScheduleScope,
  type Room,
  type Task,
  type TaskCategory,
} from '../lib/tasks'

interface Props {
  householdId: string
  task: Task | null
  tasks: Task[]
  rooms: Room[]
  categories: TaskCategory[]
  onClose: () => void
  inline?: boolean
}

export function TaskFormSheet({ householdId, task, tasks, rooms, categories, onClose, inline = false }: Props) {
  const { t, i18n } = useTranslation()
  const notify = useToast()
  const original = useRef(task).current
  const focusName = useCallback((field: HTMLInputElement | null) => {
    if (inline) field?.focus({ preventScroll: true })
  }, [inline])
  const submitting = useRef(false)
  const [refKind, setRefKind] = useState<'category' | 'room' | null>(null)
  const [dirty, setDirty] = useState(false)
  const [category, setCategory] = useState(task?.category ?? 'other')
  const [room, setRoom] = useState(task?.room ?? '')
  const [cadence, setCadence] = useState<CadenceType>(task?.cadence_type ?? 'interval')
  const [scope,setScope] = useState<ScheduleScope>(task?.scope ?? 'shared')
  const [months,setMonths] = useState(task?.active_months ?? [])
  const [seasonal,setSeasonal] = useState(Boolean(task?.active_months?.length))
  const [covers,setCovers] = useState(task?.covers?.map(item => item.id) ?? [])
  const [coverSearch,setCoverSearch] = useState('')
  const [name, setName] = useState(task?.name ?? '')
  const [error, setError] = useState('')
  const create = useCreateTask(householdId)
  const update = useUpdateTask(householdId)
  const duplicate =
    normalizeTaskName(name) !== normalizeTaskName(task?.name ?? '') &&
    tasks.some((other) => other.id !== task?.id && normalizeTaskName(other.name) === normalizeTaskName(name))

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    if (!name.trim()) return setError(t('catalog.enterTaskName'))
    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '')
    const points = parseDecimal(value('points'))
    if (!Number.isFinite(points) || points <= 0 || points > 100) {
      const field = event.currentTarget.elements.namedItem('points') as HTMLInputElement
      field.setCustomValidity(t('completion.positivePoints'))
      field.reportValidity()
      field.setCustomValidity('')
      return
    }
    const input = {
      name: name.trim(),
      category,
      room,
      points,
      cadence_type: cadence,
      interval_days: cadence === 'interval' ? Number(value('interval')) : 0,
      min_gap_days: Number(value('gap')),
      estimated_minutes: Number(value('minutes')),
      aliases: value('aliases').trim(),
      description: value('description').trim(),
      priority: Number(value('priority')),
      counts_toward_weekly_goal: form.has('counts'),

    }
    if (seasonal && !months.length) return setError(t('workload.chooseMonths'))
    const schedule = { scope, active_months: seasonal ? [...months].sort((a,b) => a-b) : [], covers }
    const scopeChanged = Boolean(original && scope !== (original.scope ?? 'shared'))
    if (scopeChanged && !window.confirm(t('workload.scopeWarning'))) return
    setError('')
    submitting.current = true
    try {
      if (original) {
        const baseline = {
          ...original,
          aliases: original.aliases ?? '',
          description: original.description ?? '',
          priority: original.priority ?? 0,
        }
        const patch = Object.fromEntries((Object.keys(input) as (keyof typeof input)[])
          .filter((key) => input[key] !== baseline[key])
          .map((key) => [key, input[key]]))
        if (scopeChanged) Object.assign(patch, { scope, confirm_scope_change: true })
        if (JSON.stringify(schedule.active_months) !== JSON.stringify(original.active_months ?? [])) Object.assign(patch, { active_months: schedule.active_months })
        if (JSON.stringify(covers) !== JSON.stringify(original.covers?.map(item => item.id) ?? [])) Object.assign(patch, { covers })
        if (Object.keys(patch).length) {
          await update.mutateAsync({ taskId: original.id, patch })
          notify({ text: t('catalog.taskSaved') })
        }
      } else {
        await create.mutateAsync({ ...input, ...schedule, is_active: true })
        notify({ text: t('catalog.taskSaved') })
      }
      onClose()
    } catch (failure) {
      setError(errorMessage(failure, t('catalog.saveTaskFailed')))
    } finally {
      submitting.current = false
    }
  }

  const pending = create.isPending || update.isPending
  const fields = (
    <>
      <form className={inline ? "task-form inline-task-form" : "sheet-body task-form"}
        data-inline-draft={inline ? (pending ? "pending" : dirty ? "dirty" : "clean") : undefined}
        onChange={() => setDirty(true)} onSubmit={save}>
        <Field label={t('common.name')}>
          <input
            ref={focusName}
            name="name"
            required
            pattern=".*\S.*"
            maxLength={160}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {duplicate && <p role="status">{t('catalog.duplicateTask')}</p>}
        <div className="field-pair">
          <Field label={t('common.points')}>
            <input
              name="points"
              required
              type="text"
              inputMode="decimal"
              defaultValue={decimalInput(task?.points ?? 1)}
            />
          </Field>
          <Field label={t('catalog.estimatedTime')}>
            <input
              name="minutes"
              type="number"
              min="1"
              max="1440"
              defaultValue={task?.estimated_minutes || ''}
            />
          </Field>
        </div>
        <Field label={t('common.category')}>
          <select name="category" required value={category} onChange={(e) => setCategory(e.target.value)}>
            {task?.expand?.category && !categories.some(({ id }) => id === task.category) && (
              <option value={task.category}>{categoryName(task.expand.category)}</option>
            )}
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {categoryName(category)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('catalog.frequency')}>
          <select value={cadence} onChange={(event) => setCadence(event.target.value as CadenceType)}>
            <option value="interval">{t('catalog.recurringAdverb')}</option>
            <option value="on_demand">{t('catalog.asNeeded')}</option>
          </select>
        </Field>
        <Field label={t('workload.scope')}>
          <select value={scope} onChange={(event) => setScope(event.target.value as ScheduleScope)}>
            <option value="shared">{t('workload.shared')}</option>
            <option value="personal">{t('workload.personal')}</option>
          </select>
        </Field>
        {cadence === 'interval' && (
          <Field label={t('catalog.targetInterval')}>
            <input
              name="interval"
              required
              type="number"
              min="1"
              max="36500"
              defaultValue={task?.interval_days || 7}
            />
          </Field>
        )}
        <Field label={t('common.room')}>
          <select name="room" value={room} onChange={(e) => setRoom(e.target.value)}>
            <option value="">{t('common.noRoom')}</option>
            {task?.expand?.room && !rooms.some(({ id }) => id === task.room) && (
              <option value={task.room}>{task.expand.room.name}</option>
            )}
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="ref-links">
          <button type="button" onClick={() => setRefKind('room')}>
            {t('catalog.addRoom')}
          </button>
          <button type="button" onClick={() => setRefKind('category')}>
            {t('catalog.addCategory')}
          </button>
        </div>
        <details>
          <summary>{t('catalog.additional')}</summary>
          <div className="completion-details">
            <Field label={t('catalog.minInterval')}>
              <input name="gap" type="number" min="1" max="36500" defaultValue={task?.min_gap_days || ''} />
            </Field>
            <Field label={t('catalog.priority')}>
              <select name="priority" defaultValue={task?.priority ?? 0}>
                {(task?.priority ?? 0) > 2 && <option value={task?.priority}>{t('workload.legacyPriority', { value: task?.priority })}</option>}
                {[0, 1, 2].map(value => <option key={value} value={value}>{t('workload.priority' + value)}</option>)}
              </select>
            </Field>
            <label><input type="checkbox" checked={seasonal} onChange={event => setSeasonal(event.target.checked)} />{t('workload.seasonal')}</label>
            {seasonal && <fieldset className="schedule-months">
              <legend>{t('workload.months')}</legend>
              {Array.from({ length: 12 }, (_, index) => {
                const month = index + 1
                const label = new Intl.DateTimeFormat(i18n.language, { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024,index,1)))
                return <label key={month}><input type="checkbox" checked={months.includes(month)}
                  onChange={event => setMonths(current => event.target.checked ? [...current, month] : current.filter(value => value !== month))} />{label}</label>
              })}
            </fieldset>}
            <details>
              <summary>{t('workload.covers')} ({covers.length})</summary>
              <label>{t('completion.searchTask')}<input type="search" value={coverSearch} onChange={event => setCoverSearch(event.target.value)} /></label>
              <ul>{tasks.filter(candidate => candidate.id !== task?.id &&
                (covers.includes(candidate.id) || candidate.is_active && candidate.cadence_type === 'interval' &&
                (candidate.scope ?? 'shared') === scope && !candidate.covers?.length &&
                JSON.stringify(candidate.active_months ?? []) === JSON.stringify(seasonal && months.length < 12 ? [...months].sort((a,b) => a-b) : []) &&
                normalizeTaskName(candidate.name).includes(normalizeTaskName(coverSearch)))).slice(0, Math.max(12,covers.length)).map(candidate => <li key={candidate.id}>
                <label><input type="checkbox" checked={covers.includes(candidate.id)} onChange={event =>
                  setCovers(current => event.target.checked ? [...current,candidate.id] : current.filter(id => id !== candidate.id))} />{candidate.name}</label>
              </li>)}</ul>
            </details>
            <Field label={t('catalog.aliases')}>
              <input name="aliases" maxLength={300} defaultValue={task?.aliases} />
            </Field>
            <Field label={t('catalog.taskNote')}>
              <textarea name="description" maxLength={2000} defaultValue={task?.description} />
            </Field>
            <label>
              <input name="counts" type="checkbox" defaultChecked={task?.counts_toward_weekly_goal ?? true} />{' '}
              {t('catalog.countsTowardGoal')}
            </label>
          </div>
        </details>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="sheet-actions">
          {inline && <button type="button" disabled={pending} onClick={() => {
            if (!dirty || window.confirm(t('dialog.discardSummary'))) onClose()
          }}>{t('common.cancel')}</button>}
          <button className="primary-button" disabled={create.isPending || update.isPending}>
            {create.isPending || update.isPending ? t('common.saving') : t('catalog.saveTask')}
          </button>
        </div>
      </form>
      {refKind && (
        <RefCreateSheet
          kind={refKind}
          householdId={householdId}
          onCreated={(id) => {
            if (refKind === 'room') setRoom(id)
            else setCategory(id)
            setDirty(true)
          }}
          onClose={() => setRefKind(null)}
        />
      )}
    </>
  )
  if (inline) return fields
  return (
    <Dialog title={t('catalog.newTask')} dirty={dirty} pending={pending} onClose={onClose} fullScreen>
      {fields}
    </Dialog>
  )
}
