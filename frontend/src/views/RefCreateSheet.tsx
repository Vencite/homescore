import { useToast } from '../lib/toast'
import { categoryName } from '../lib/tasks'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../components/ui/Dialog'
import { errorMessage } from '../lib/api'
import { standardSchemaResolver } from '@hookform/resolvers/standard-schema'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { IconField } from '../components/IconField'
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
  sort_order: z.number().int().safe().optional(),
})

type RefFormValues = z.infer<typeof refSchema>

type RefEdit = { type: 'room'; record: Room } | { type: 'category'; record: TaskCategory }

type RefCreateSheetProps = {
  kind: 'room' | 'category'
  householdId: string
  onClose: () => void
  onCreated?: (id: string) => void
  editing?: RefEdit | null
}

export function RefCreateSheet({ kind, householdId, onClose, onCreated, editing }: RefCreateSheetProps) {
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
    control,
    setValue,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty, dirtyFields },
  } = useForm<RefFormValues>({
    resolver: standardSchemaResolver(refSchema),
    defaultValues: {
      name: editing?.type === 'category' ? categoryName(editing.record) : editing?.record.name ?? '',
      kind: editing?.type === 'category' ? editing.record.kind : 'cleaning',
      icon: editing?.record.icon ?? '',
      sort_order: editing?.record.sort_order,
    },
  })

  const icon = useWatch({ control, name: 'icon' })
  const isEditing = Boolean(editing)

  const onSubmit = async (values: RefFormValues) => {
    try {
      if (isRoom) {
        if (editing?.type === 'room') {
          await updateRoomMutation.mutateAsync({
            roomId: editing.record.id,
            patch: { name: values.name.trim(), ...(dirtyFields.icon ? { icon: values.icon || '' } : {}) },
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
            patch: { ...(dirtyFields.name ? { name: values.name.trim() } : {}), kind: values.kind, ...(dirtyFields.sort_order ? { sort_order: values.sort_order } : {}), ...(dirtyFields.icon ? { icon: values.icon || '' } : {}) },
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
    <Dialog title={title} dirty={isDirty} pending={isSubmitting} onClose={onClose} fullScreen={!isEditing}>
      <form className="sheet-body task-form" onSubmit={handleSubmit(onSubmit)}>
        <label className="field">
          <span>{t('common.name')}</span>
          <input
            autoComplete="off"
            data-initial-focus={!isEditing}
            enterKeyHint="done"
            placeholder={t(isRoom ? 'rooms.namePlaceholder' : 'categories.namePlaceholder')}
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
              {(Object.keys(categoryKindLabels) as Array<TaskCategory['kind']>).map((value) => (
                <option key={value} value={value}>
                  {t(categoryKindLabels[value])}
                </option>
              ))}
            </select>
          </label>
        )}

        {editing?.type === 'category' && <label className="field">
          <span>{t('catalogueDeletion.sortOrder')}</span>
          <input type="number" step={1} required aria-invalid={Boolean(errors.sort_order)}
            {...register('sort_order', { valueAsNumber: true })} />
          {errors.sort_order && <span className="field-error" role="alert">{t('catalogueDeletion.invalidSortOrder')}</span>}
        </label>}

        <IconField value={icon ?? ''} disabled={isSubmitting}
          onChange={(icon) => setValue('icon', icon, { shouldDirty: true })} />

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
