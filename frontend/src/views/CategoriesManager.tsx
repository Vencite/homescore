import { useToast } from '../lib/toast'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, errorMessage } from '../lib/api'
import { AnchoredPopover } from '../components/ui/AnchoredPopover'
import { Dialog } from '../components/ui/Dialog'
import { RoomIcon } from '../components/RoomIcon'
import { useState } from 'react'
import { ListChecks, MoreHorizontal, Pencil, Plus, Tag } from 'lucide-react'
import { categoryName, categoryKindLabels, useCategoriesAll, useUpdateCategory, type TaskCategory } from '../lib/tasks'
import { RefCreateSheet } from './RefCreateSheet'

type CategoriesManagerProps = {
  householdId: string
}

export function CategoriesManager({ householdId }: CategoriesManagerProps) {
  const { t } = useTranslation()
  const notify = useToast()
  const cache = useQueryClient()
  const [removing, setRemoving] = useState<TaskCategory | null>(null)
  const remove = useMutation({
    mutationFn: (id: string) => api('/categories/' + encodeURIComponent(id), 'DELETE'),
    onSuccess: async () => {
      await Promise.all(
        ['tasks', 'recommendations', 'scores', 'statistics'].map((key) => cache.invalidateQueries({ queryKey: [key] })),
      )
      notify({ text: t('catalog.categoryRemoved') })
      setRemoving(null)
    },
  })
  const categoriesQuery = useCategoriesAll(householdId)
  const updateMutation = useUpdateCategory(householdId)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editing, setEditing] = useState<TaskCategory | null>(null)

  const categories = categoriesQuery.data ?? []

  const openCreate = () => {
    setEditing(null)
    setSheetOpen(true)
  }

  const openEdit = (category: TaskCategory) => {
    setEditing(category)
    setSheetOpen(true)
  }

  const closeSheet = () => {
    setSheetOpen(false)
    setEditing(null)
  }

  const handleToggle = (category: TaskCategory) => {
    updateMutation.mutate({
      categoryId: category.id,
      patch: { is_active: !category.is_active },
    }, {
      onSuccess: () => notify({ text: t('catalog.categorySaved') }),
      onError: () => notify({ text: t('catalog.saveFailed'), variant: 'error' }),
    })
  }

  return (
    <div className="task-catalog">
      {(categories.length > 0 || !categoriesQuery.isSuccess) && <div className="catalog-toolbar">
        <button className="primary-button catalog-add" type="button" onClick={openCreate}>
          <Plus aria-hidden="true" />
          <span>{t('catalog.addCategory')}</span>
        </button>
      </div>}

      {categoriesQuery.isLoading ? (
        <p className="catalog-status">{t('catalog.loadingCategories')}</p>
      ) : categoriesQuery.isError ? (
        <p className="form-error">{t('catalog.categoryLoadFailed')}</p>
      ) : categories.length === 0 ? (
        <article className="info-card catalog-empty">
          <ListChecks aria-hidden="true" />
          <h3>{t('catalog.noCategories')}</h3>
          <p>{t('catalog.firstCategoryHint')}</p>
          <div className="catalog-empty-actions">
            <button className="primary-button" type="button" onClick={openCreate}>
              <Tag aria-hidden="true" />
              <span>{t('catalog.firstCategory')}</span>
            </button>
          </div>
        </article>
      ) : (
        <ul className="task-list" aria-label={t('catalog.categoryList')}>
          {categories.map((category) => {
            const isGlobal = category.builtin
            return (
              <li key={category.id} className={category.is_active ? 'task-item' : 'task-item is-archived'}>
                <div className="task-main">
                  <div className="task-headline">
                    {category.icon && (
                      <span aria-hidden="true">
                        <RoomIcon icon={category.icon} />
                      </span>
                    )}
                    <h3>{categoryName(category)}</h3>
                    {t(categoryKindLabels[category.kind]) !== categoryName(category) && (
                      <small>{t(categoryKindLabels[category.kind])}</small>
                    )}
                  </div>
                  <ul className="task-meta">
                    {isGlobal ? (
                      <li className="ref-global">{t('catalog.defaultCategory')}</li>
                    ) : (
                      <li>{category.is_active ? t('catalog.activeCategory') : t('common.disabled')}</li>
                    )}
                  </ul>
                </div>
                {
                  <div className="task-actions">
                    <button
                      className="icon-button"
                      type="button"
                      aria-label={t('catalog.editCategory')}
                      onClick={() => openEdit(category)}
                    >
                      <Pencil aria-hidden="true" /> {' ' + t('common.edit')}
                    </button>
                    {category.id !== 'other' && (
                      <AnchoredPopover trigger={<MoreHorizontal />} label={t('catalog.moreFor', { name: categoryName(category) })} iconOnly>
                        {(close) => (
                          <>
                            <button disabled={updateMutation.isPending} onClick={() => { close(); handleToggle(category) }}>
                              {category.is_active ? t('common.disable') : t('common.enable')}
                            </button>
                            <button onClick={() => { close(); remove.reset(); setRemoving(category) }}>{t('common.remove')}</button>
                          </>
                        )}
                      </AnchoredPopover>
                    )}
                  </div>
                }
              </li>
            )
          })}
        </ul>
      )}

      {removing && (
        <Dialog
          title={t('catalog.confirmDeleteCategory', { name: categoryName(removing) })}
          onClose={() => setRemoving(null)}
          pending={remove.isPending}
        >
          <div className="sheet-body">
            <p>
              {t('catalog.removeCategoryHint')}
            </p>
            {remove.isError && (
              <p role="alert">{errorMessage(remove.error, t('catalog.removeCategoryFailed'))}</p>
            )}
            <div className="sheet-actions">
              <button disabled={remove.isPending} onClick={() => setRemoving(null)}>
                {t('common.cancel')}
              </button>
              <button
                className="danger"
                disabled={remove.isPending}
                onClick={() => remove.mutate(removing.id)}
              >
                {t('catalog.removeCategory')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {sheetOpen && (
        <RefCreateSheet
          kind="category"
          householdId={householdId}
          onClose={closeSheet}
          editing={editing ? { type: 'category', record: editing } : null}
        />
      )}
    </div>
  )
}
