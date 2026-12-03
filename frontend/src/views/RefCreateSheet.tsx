import { useToast } from '../lib/toast'
import { categoryName } from '../lib/tasks'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../components/ui/Dialog'
import { errorMessage } from '../lib/api'
import { standardSchemaResolver } from '@hookform/resolvers/standard-schema'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { ROOM_ICONS } from '../components/RoomIcon'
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
  name: z.string().trim().min(2, 'catalog.nameMinLength'),
  kind: z.enum(['cleaning', 'cooking', 'pets', 'other']).optional(),
  icon: z.string().trim().max(64).optional(),
})

type RefFormValues = z.infer<typeof refSchema>

type RefEdit = { type: 'room'; record: Room } | { type: 'category'; record: TaskCategory }

type RefCreateSheetProps = {
  kind: 'room' | 'category'
  householdId: string
  onClose: () => void
  onCreated?: (id: string) => void
  editing?: RefEdit | null
  csvName?: string
}

export function RefCreateSheet({ kind, householdId, onClose, onCreated, editing, csvName }: RefCreateSheetProps) {
  const { t } = useTranslation()
  const notify = useToast()
  const createRoomMutation = useCreateRoom(householdId)
  const createCategoryMutation = useCreateCategory(householdId)
  const updateRoomMutation = useUpdateRoom(householdId)
  const updateCategoryMutation = useUpdateCategory(householdId)

  const effectiveKind = editing?.type ?? kind
  const isRoom = effectiveKind === 'room'

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty, dirtyFields },
  } = useForm<RefFormValues>({
    resolver: standardSchemaResolver(refSchema),
    defaultValues: {
      name: editing?.type === 'category' ? categoryName(editing.record) : editing?.record.name ?? csvName ?? '',
      kind: editing?.type === 'category' ? editing.record.kind : csvName === undefined ? 'cleaning' : undefined,
      icon: editing?.record.icon ?? '',
    },
  })

  const isEditing = Boolean(editing)

  const onSubmit = async (values: RefFormValues) => {
    if (!isRoom && csvName !== undefined && !values.kind) {
      setError('root.server', { message: t('csv.chooseKind') })
      return
    }
    try {
      if (isRoom) {
        if (editing?.type === 'room') {
          await updateRoomMutation.mutateAsync({
            roomId: editing.record.id,
            patch: { name: values.name.trim(), icon: values.icon || '' },
          })
        } else {
          const room = await createRoomMutation.mutateAsync({
            name: values.name.trim(),
            icon: values.icon || '',
            sort_order: 0,
            is_active: true,
          })
          onCreated?.(room.id)
        }
      } else {
        if (editing?.type === 'category') {
          await updateCategoryMutation.mutateAsync({
            categoryId: editing.record.id,
            patch: { ...(dirtyFields.name ? { name: values.name.trim() } : {}), kind: values.kind, icon: values.icon },
          })
        } else {
          const category = await createCategoryMutation.mutateAsync({
            name: values.name.trim(),
            kind: values.kind ?? 'cleaning',
            icon: values.icon,
            sort_order: 0,
            is_active: true,
          })
          onCreated?.(category.id)
        }
      }
    } catch (error) {
      setError('root.server', { message: errorMessage(error, t('catalog.saveFailed')) })
      return
    }
    notify({ text: t(isRoom ? 'catalog.roomSaved' : 'catalog.categorySaved') })
    onClose()
  }

  const title = isRoom
    ? isEditing
      ? t('catalog.editRoom')
      : t('catalog.addRoom')
    : isEditing
      ? t('catalog.editCategory')
      : t('catalog.addCategory')
  return (
    <Dialog title={title} dirty={isDirty} pending={isSubmitting} onClose={onClose}>
      <form className="sheet-body task-form" onSubmit={handleSubmit(onSubmit)}>
        <label className="field">
          <span>{t('common.name')}</span>
          <input
            autoComplete="off"
            placeholder={isRoom ? 'np. Kuchnia' : 'np. Pranie'}
            maxLength={120}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'ref-name-error' : undefined}
            {...register('name')}
          />
          {errors.name ? (
            <span id="ref-name-error" className="field-error">
              {t(errors.name.message ?? 'catalog.nameMinLength')}
            </span>
          ) : null}
        </label>

        {isRoom ? null : (
          <label className="field">
            <span>{t('common.kind')}</span>
            <select disabled={editing?.type === 'category' && editing.record.builtin} {...register('kind', { setValueAs: (value: string) => value || undefined })}>
              {csvName !== undefined && <option value="">{t('csv.chooseKind')}</option>}
              {(Object.keys(categoryKindLabels) as Array<TaskCategory['kind']>).map((value) => (
                <option key={value} value={value}>
                  {t(categoryKindLabels[value])}
                </option>
              ))}
            </select>
          </label>
        )}

        <fieldset className="icon-picker">
          <legend>{t('common.icon')}</legend>
          <div className="icon-picker-grid">
            {ROOM_ICONS.map((option) => (
              <label key={option.value || 'none'} className="icon-picker-option">
                <input
                  aria-label={option.value || t('catalog.noIcon')}
                  type="radio"
                  value={option.value}
                  {...register('icon')}
                />
                <span>{option.value ? option.label : t('common.none')}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {errors.root?.server?.message && (
          <p className="form-error" role="alert">
            {errors.root.server.message}
          </p>
        )}
        <div className="sheet-actions">
          <button className="primary-button" type="submit" disabled={isSubmitting}>
            {isSubmitting
              ? t('common.saving')
              : isEditing
                ? t('common.saveChanges')
                : isRoom
                  ? t('catalog.addRoom')
                  : t('catalog.addCategory')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
