import { useEffect, useMemo } from 'react'
import { standardSchemaResolver } from '@hookform/resolvers/standard-schema'
import { useForm } from 'react-hook-form'
import { X } from 'lucide-react'
import { z } from 'zod'
import {
  cadenceLabels,
  categoryKindLabels,
  intervalPresets,
  taskTypeLabels,
  useCategories,
  useCreateTask,
  useRooms,
  useUpdateTask,
  type CadenceType,
  type Task,
  type TaskType,
} from '../lib/tasks'

const taskSchema = z
  .object({
    name: z.string().min(1, 'Podaj nazwę').max(160, 'Maksymalnie 160 znaków'),
    description: z.string().max(2000, 'Maksymalnie 2000 znaków').optional(),
    room: z.string().min(1, 'Wybierz pomieszczenie'),
    category: z.string().min(1, 'Wybierz kategorię'),
    points: z.coerce.number().positive('Punkty muszą być > 0').max(100, 'Maksymalnie 100'),
    task_type: z.enum(['quick', 'normal', 'big', 'seasonal']),
    cadence_type: z.enum(['interval', 'on_demand']).default('interval'),
    interval_days: z.coerce.number().int().min(1, 'Interwał min. 1 dzień').optional(),
    counts_toward_weekly_goal: z.boolean(),
    priority: z.coerce.number().int().min(0).optional(),
    is_active: z.boolean(),
  })
  .refine(
    (data) =>
      data.cadence_type === 'on_demand' ||
      (typeof data.interval_days === 'number' && data.interval_days >= 1),
    {
      message: 'Podaj interwał w dniach (>= 1) dla zadania cyklicznego',
      path: ['interval_days'],
    },
  )

type TaskFormValues = z.infer<typeof taskSchema>

type TaskFormSheetProps = {
  open: boolean
  householdId: string
  userId: string
  isDesktop: boolean
  task?: Task | null
  onClose: () => void
  onRequestCreateRef?: (kind: 'room' | 'category') => void
}

const defaultValues: TaskFormValues = {
  name: '',
  description: '',
  room: '',
  category: '',
  points: 1,
  task_type: 'normal',
  cadence_type: 'interval',
  interval_days: 7,
  counts_toward_weekly_goal: true,
  priority: 0,
  is_active: true,
}

export function TaskFormSheet({
  open,
  householdId,
  userId,
  isDesktop,
  task,
  onClose,
  onRequestCreateRef,
}: TaskFormSheetProps) {
  const roomsQuery = useRooms(householdId)
  const categoriesQuery = useCategories(householdId)
  const createMutation = useCreateTask(householdId)
  const updateMutation = useUpdateTask(householdId)

  const isEdit = Boolean(task)

  const initialValues = useMemo<TaskFormValues>(() => {
    if (!task) return defaultValues
    return {
      name: task.name ?? '',
      description: task.description ?? '',
      room: task.room ?? '',
      category: task.category ?? '',
      points: task.points ?? 1,
      task_type: (task.task_type as TaskType) ?? 'normal',
      cadence_type: (task.cadence_type as CadenceType) ?? 'interval',
      interval_days: task.interval_days ?? 7,
      counts_toward_weekly_goal: task.counts_toward_weekly_goal ?? true,
      priority: task.priority ?? 0,
      is_active: task.is_active ?? true,
    }
  }, [task])

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormValues>({
    resolver: standardSchemaResolver(taskSchema),
    defaultValues: initialValues,
  })

  useEffect(() => {
    if (open) {
      reset(initialValues)
    }
  }, [open, initialValues, reset])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const cadence = watch('cadence_type')
  const intervalValue = watch('interval_days')

  const onSubmit = async (values: TaskFormValues) => {
    const payload = {
      household: householdId,
      room: values.room,
      category: values.category,
      name: values.name,
      description: values.description?.trim() ? values.description.trim() : undefined,
      points: values.points,
      task_type: values.task_type,
      cadence_type: values.cadence_type,
      interval_days: values.cadence_type === 'interval' ? values.interval_days : null,
      counts_toward_weekly_goal: values.counts_toward_weekly_goal,
      priority: values.priority ?? 0,
      is_active: values.is_active,
      ...(isEdit ? {} : { created_by: userId }),
    }

    if (isEdit && task) {
      await updateMutation.mutateAsync({ taskId: task.id, patch: payload })
    } else {
      await createMutation.mutateAsync(payload)
    }
    onClose()
  }

  if (!open) return null

  const rooms = roomsQuery.data ?? []
  const categories = categoriesQuery.data ?? []

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className={`sheet-panel ${isDesktop ? 'is-desktop' : ''}`}
        role="document"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sheet-header">
          <div>
            <p className="section-label">{isEdit ? 'Edycja zadania' : 'Nowe zadanie'}</p>
            <h2>{isEdit ? task?.name : 'Dodaj zadanie'}</h2>
          </div>
          <button className="icon-button" type="button" aria-label="Zamknij" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </header>

        <form className="sheet-body task-form" onSubmit={handleSubmit(onSubmit)}>
          <label className="field">
            <span>Nazwa</span>
            <input
              autoComplete="off"
              placeholder="np. Umyć zlew"
              maxLength={160}
              {...register('name')}
            />
            {errors.name ? <span className="field-error">{errors.name.message}</span> : null}
          </label>

          <label className="field">
            <span>Opis (opcjonalnie)</span>
            <textarea
              placeholder="Krótki opis, kroki albo uwagi"
              maxLength={2000}
              rows={3}
              {...register('description')}
            />
            {errors.description ? (
              <span className="field-error">{errors.description.message}</span>
            ) : null}
          </label>

          <div className="field-row">
            <div className="field">
              <span>Pomieszczenie</span>
              <select {...register('room')}>
                <option value="">Wybierz…</option>
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name}
                  </option>
                ))}
              </select>
              {errors.room ? <span className="field-error">{errors.room.message}</span> : null}
              {rooms.length === 0 && onRequestCreateRef ? (
                <button
                  className="field-link"
                  type="button"
                  onClick={() => onRequestCreateRef('room')}
                >
                  + Dodaj pierwsze pomieszczenie
                </button>
              ) : null}
            </div>

            <div className="field">
              <span>Kategoria</span>
              <select {...register('category')}>
                <option value="">Wybierz…</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                    {category.household ? '' : ` (${categoryKindLabels[category.kind]})`}
                  </option>
                ))}
              </select>
              {errors.category ? (
                <span className="field-error">{errors.category.message}</span>
              ) : null}
              {categories.length === 0 && onRequestCreateRef ? (
                <button
                  className="field-link"
                  type="button"
                  onClick={() => onRequestCreateRef('category')}
                >
                  + Dodaj pierwszą kategorię
                </button>
              ) : null}
            </div>
          </div>

            <div className="field-row">
              <label className="field">
                <span>Punkty</span>
                <input type="number" step="0.25" min="0.25" max="100" {...register('points')} />
                {errors.points ? <span className="field-error">{errors.points.message}</span> : null}
              </label>

              <label className="field">
                <span>Typ</span>
                <select {...register('task_type')}>
                  {(Object.keys(taskTypeLabels) as TaskType[]).map((value) => (
                    <option key={value} value={value}>
                      {taskTypeLabels[value]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="field-row">
              <div className="field">
                <span>Harmonogram</span>
                <div className="cadence-toggle">
                  {(['interval', 'on_demand'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`cadence-chip ${cadence === value ? 'is-active' : ''}`}
                      onClick={() => setValue('cadence_type', value, { shouldValidate: true })}
                    >
                      {cadenceLabels[value]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {cadence === 'on_demand' ? (
              <p className="field-hint">
                To zadanie nie będzie liczone jako zaległe na podstawie daty. Nadal może dawać
                punkty po wykonaniu.
              </p>
            ) : (
              <label className="field">
                <span>Interwał (dni)</span>
                <input
                  type="number"
                  step="1"
                  min="1"
                  placeholder="np. 7"
                  {...register('interval_days')}
                />
                {errors.interval_days ? (
                  <span className="field-error">{errors.interval_days.message}</span>
                ) : null}
                <span className="field-presets" aria-hidden="true">
                  {intervalPresets.map((preset) => (
                    <button
                      key={preset.value}
                      className={
                        Number(intervalValue) === preset.value
                          ? 'preset-chip active'
                          : 'preset-chip'
                      }
                      type="button"
                      onClick={() =>
                        setValue('interval_days', preset.value, { shouldValidate: true })
                      }
                    >
                      {preset.label}
                    </button>
                  ))}
                </span>
              </label>
            )}

            <label className="field">
              <span>Priorytet (opcjonalnie, większy = ważniejsze)</span>
              <input type="number" step="1" min="0" {...register('priority')} />
              {errors.priority ? (
                <span className="field-error">{errors.priority.message}</span>
              ) : null}
            </label>

            <div className="field-row">
              <label className="checkbox-field">
                <input type="checkbox" {...register('counts_toward_weekly_goal')} />
                Liczy się do celu tygodniowego
              </label>
              <label className="checkbox-field">
                <input type="checkbox" {...register('is_active')} />
                Aktywne
              </label>
            </div>

            <div className="sheet-actions">
              <button className="text-button" type="button" onClick={onClose}>
                Anuluj
              </button>
              <button className="primary-button" type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Zapisywanie…' : isEdit ? 'Zapisz zmiany' : 'Dodaj zadanie'}
              </button>
            </div>
          </form>
      </div>
    </div>
  )
}
