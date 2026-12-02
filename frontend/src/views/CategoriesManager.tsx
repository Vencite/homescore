import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, errorMessage } from '../lib/api'
import { Dialog } from '../components/ui/Dialog'
import { RoomIcon } from '../components/RoomIcon'
import { useState } from 'react'
import { ListChecks, Pencil, Plus, Power, Tag } from 'lucide-react'
import { categoryKindLabels, useCategoriesAll, useUpdateCategory, type TaskCategory } from '../lib/tasks'
import { RefCreateSheet } from './RefCreateSheet'

type CategoriesManagerProps = {
  householdId: string
}

export function CategoriesManager({ householdId }: CategoriesManagerProps) {
  const cache = useQueryClient()
  const [removing, setRemoving] = useState<TaskCategory | null>(null)
  const remove = useMutation({
    mutationFn: (id: string) => api('/categories/' + encodeURIComponent(id), 'DELETE'),
    onSuccess: async () => {
      await Promise.all(
        ['tasks', 'recommendations', 'scores'].map((key) => cache.invalidateQueries({ queryKey: [key] })),
      )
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
    })
  }

  return (
    <div className="task-catalog">
      <div className="catalog-toolbar">
        <button className="primary-button catalog-add" type="button" onClick={openCreate}>
          <Plus aria-hidden="true" />
          <span>Dodaj kategorię</span>
        </button>
      </div>

      {categoriesQuery.isLoading ? (
        <p className="catalog-status">Ładowanie kategorii…</p>
      ) : categoriesQuery.isError ? (
        <p className="form-error">Nie udało się pobrać kategorii.</p>
      ) : categories.length === 0 ? (
        <article className="info-card catalog-empty">
          <ListChecks aria-hidden="true" />
          <h3>Brak kategorii</h3>
          <p>Dodaj pierwszą kategorię, żeby przypisywać do niej zadania.</p>
          <div className="catalog-empty-actions">
            <button className="primary-button" type="button" onClick={openCreate}>
              <Tag aria-hidden="true" />
              <span>Dodaj pierwszą kategorię</span>
            </button>
          </div>
        </article>
      ) : (
        <ul className="task-list" aria-label="Lista kategorii">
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
                    <h3>{category.name}</h3>
                    {categoryKindLabels[category.kind] !== category.name && (
                      <small>{categoryKindLabels[category.kind]}</small>
                    )}
                  </div>
                  <ul className="task-meta">
                    {isGlobal ? (
                      <li className="ref-global">Domyślna</li>
                    ) : (
                      <li>{category.is_active ? 'Aktywna' : 'Wyłączona'}</li>
                    )}
                  </ul>
                </div>
                {
                  <div className="task-actions">
                    <button
                      className="icon-button"
                      type="button"
                      aria-label="Edytuj kategorię"
                      onClick={() => openEdit(category)}
                    >
                      <Pencil aria-hidden="true" /> Edytuj
                    </button>
                    {category.id !== 'other' && (
                      <>
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={category.is_active ? 'Wyłącz kategorię' : 'Włącz kategorię'}
                          disabled={updateMutation.isPending}
                          onClick={() => handleToggle(category)}
                        >
                          <Power aria-hidden="true" /> {category.is_active ? 'Wyłącz' : 'Włącz'}
                        </button>
                        <button
                          onClick={() => {
                            remove.reset()
                            setRemoving(category)
                          }}
                        >
                          Usuń
                        </button>
                      </>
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
          title={'Usunąć kategorię „' + removing.name + '”?'}
          onClose={() => setRemoving(null)}
          pending={remove.isPending}
        >
          <div className="sheet-body">
            <p>
              Zadania z tej kategorii przejdą do „Inne”. Wcześniejsze wykonania zachowają zapisaną kategorię.
            </p>
            {remove.isError && (
              <p role="alert">{errorMessage(remove.error, 'Nie udało się usunąć kategorii.')}</p>
            )}
            <div className="sheet-actions">
              <button disabled={remove.isPending} onClick={() => setRemoving(null)}>
                Anuluj
              </button>
              <button
                className="danger"
                disabled={remove.isPending}
                onClick={() => remove.mutate(removing.id)}
              >
                Usuń kategorię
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
