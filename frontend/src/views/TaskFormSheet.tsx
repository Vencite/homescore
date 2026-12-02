import { decimalInput, parseDecimal } from '../lib/decimal'
import { categoryName } from '../lib/tasks'
import { useTranslation } from 'react-i18next'
import { Field } from '../components/ui/Field'
import { useState, type FormEvent } from 'react'
import { RefCreateSheet } from './RefCreateSheet'
import { Dialog } from '../components/ui/Dialog'
import { errorMessage } from '../lib/api'
import { normalizeTaskName } from '../lib/taskSearch'
import {
  useCreateTask,
  useUpdateTask,
  type CadenceType,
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
}

export function TaskFormSheet({ householdId, task, tasks, rooms, categories, onClose }: Props) {
  const { t } = useTranslation()
  const [refKind, setRefKind] = useState<'category' | 'room' | null>(null)
  const [dirty, setDirty] = useState(false)
  const [category, setCategory] = useState(task?.category ?? 'other')
  const [room, setRoom] = useState(task?.room ?? '')
  const [cadence, setCadence] = useState<CadenceType>(task?.cadence_type ?? 'interval')
  const [name, setName] = useState(task?.name ?? '')
  const [error, setError] = useState('')
  const create = useCreateTask(householdId)
  const update = useUpdateTask(householdId)
  const duplicate =
    normalizeTaskName(name) !== normalizeTaskName(task?.name ?? '') &&
    tasks.some((other) => other.id !== task?.id && normalizeTaskName(other.name) === normalizeTaskName(name))

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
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
      is_active: task?.is_active ?? true,
    }
    setError('')
    try {
      if (task) await update.mutateAsync({ taskId: task.id, patch: input })
      else await create.mutateAsync(input)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure, t('catalog.saveTaskFailed')))
    }
  }

  return (
    <Dialog
      title={task ? t('catalog.editTask') : t('catalog.newTask')}
      dirty={dirty}
      pending={create.isPending || update.isPending}
      onClose={onClose}
    >
      <form className="sheet-body task-form" onChange={() => setDirty(true)} onSubmit={save}>
        <Field label={t('common.name')}>
          <input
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
              <input name="priority" type="number" min="0" max="1000000" defaultValue={task?.priority ?? 0} />
            </Field>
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
    </Dialog>
  )
}
