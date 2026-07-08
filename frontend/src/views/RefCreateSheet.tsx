import { useEffect } from 'react'
import { standardSchemaResolver } from '@hookform/resolvers/standard-schema'
import { useForm } from 'react-hook-form'
import { X } from 'lucide-react'
import { z } from 'zod'
import {
  categoryKindLabels,
  useCreateCategory,
  useCreateRoom,
  useUpdateCategory,
  useUpdateRoom,
  type Room,
  type TaskCategory,
} from '../lib/tasks'

const refSchema = z.object({
  name: z.string().min(1, 'Podaj nazwę').max(120, 'Maksymalnie 120 znaków'),
  kind: z.enum(['cleaning', 'cooking', 'pets', 'other']),
})

type RefFormValues = z.infer<typeof refSchema>

type RefEdit = { type: 'room'; record: Room } | { type: 'category'; record: TaskCategory }

type RefCreateSheetProps = {
  open: boolean
  kind: 'room' | 'category'
  householdId: string
  isDesktop: boolean
  onClose: () => void
  onCreated?: (id: string) => void
  editing?: RefEdit | null
}

export function RefCreateSheet({
  open,
  kind,
  householdId,
  isDesktop,
  onClose,
  onCreated,
  editing,
}: RefCreateSheetProps) {
  const createRoomMutation = useCreateRoom(householdId)
  const createCategoryMutation = useCreateCategory(householdId)
  const updateRoomMutation = useUpdateRoom(householdId)
  const updateCategoryMutation = useUpdateCategory(householdId)

  const effectiveKind = editing?.type ?? kind
  const isRoom = effectiveKind === 'room'

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RefFormValues>({
    resolver: standardSchemaResolver(refSchema),
    defaultValues: { name: '', kind: 'cleaning' },
  })

  useEffect(() => {
    if (!open) return
    if (editing) {
      reset({
        name: editing.record.name,
        kind: editing.type === 'category' ? editing.record.kind : 'cleaning',
      })
    } else {
      reset({ name: '', kind: 'cleaning' })
    }
  }, [open, editing, reset])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const isEditing = Boolean(editing)

  const onSubmit = async (values: RefFormValues) => {
    const name = values.name.trim()
    if (isRoom) {
      if (editing?.type === 'room') {
        await updateRoomMutation.mutateAsync({ roomId: editing.record.id, patch: { name } })
      } else {
        const room = await createRoomMutation.mutateAsync({
          household: householdId,
          name,
          sort_order: 0,
          is_active: true,
        })
        onCreated?.(room.id)
      }
    } else {
      if (editing?.type === 'category') {
        await updateCategoryMutation.mutateAsync({
          categoryId: editing.record.id,
          patch: { name, kind: values.kind },
        })
      } else {
        const category = await createCategoryMutation.mutateAsync({
          household: householdId,
          name,
          kind: values.kind,
          sort_order: 0,
          is_active: true,
        })
        onCreated?.(category.id)
      }
    }
    onClose()
  }

  const title = isRoom
    ? isEditing
      ? 'Edytuj pomieszczenie'
      : 'Dodaj pomieszczenie'
    : isEditing
      ? 'Edytuj kategorię'
      : 'Dodaj kategorię'
  const eyebrow = isRoom
    ? isEditing
      ? 'Pomieszczenie'
      : 'Nowe pomieszczenie'
    : isEditing
      ? 'Kategoria'
      : 'Nowa kategoria'

  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className={`sheet-panel ${isDesktop ? 'is-desktop' : ''}`}
        role="document"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sheet-header">
          <div>
            <p className="section-label">{eyebrow}</p>
            <h2>{title}</h2>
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
              placeholder={isRoom ? 'np. Kuchnia' : 'np. Pranie'}
              maxLength={120}
              {...register('name')}
            />
            {errors.name ? <span className="field-error">{errors.name.message}</span> : null}
          </label>

          {isRoom ? null : (
            <label className="field">
              <span>Rodzaj</span>
              <select {...register('kind')}>
                {(Object.keys(categoryKindLabels) as Array<TaskCategory['kind']>).map((value) => (
                  <option key={value} value={value}>
                    {categoryKindLabels[value]}
                  </option>
                ))}
              </select>
            </label>
          )}

          <p className="sheet-hint">
            {isRoom
              ? 'Pomieszczenie będzie dostępne od razu w formularzu zadania.'
              : 'Kategoria będzie dostępna od razu w formularzu zadania.'}
          </p>

          <div className="sheet-actions">
            <button className="text-button" type="button" onClick={onClose}>
              Anuluj
            </button>
            <button className="primary-button" type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'Zapisywanie…'
                : isEditing
                  ? 'Zapisz zmiany'
                  : isRoom
                    ? 'Dodaj pomieszczenie'
                    : 'Dodaj kategorię'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
