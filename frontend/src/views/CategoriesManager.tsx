import { useState } from 'react'
import { ListChecks, Pencil, Plus, Power, Tag } from 'lucide-react'
import {
  categoryKindLabels,
  useCategoriesAll,
  useUpdateCategory,
  type TaskCategory,
} from '../lib/tasks'
import { RefCreateSheet } from './RefCreateSheet'

type CategoriesManagerProps = {
  householdId: string
  isDesktop: boolean
}

export function CategoriesManager({ householdId, isDesktop }: CategoriesManagerProps) {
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
              <li
                key={category.id}
                className={category.is_active ? 'task-item' : 'task-item is-archived'}
              >
                <div className="task-main">
                  <div className="task-headline">
                    <h3>{category.name}</h3>
                    <span className="points-pill">{categoryKindLabels[category.kind]}</span>
                  </div>
                  <ul className="task-meta">
                    {isGlobal ? (
                      <li className="ref-global">Domyślna</li>
                    ) : (
                      <li>{category.is_active ? 'Aktywna' : 'Wyłączona'}</li>
                    )}
                  </ul>
                </div>
                {isGlobal ? null : (
                  <div className="task-actions">
                    <button
                      className="icon-button"
                      type="button"
                      aria-label="Edytuj kategorię"
                      title="Edytuj"
                      onClick={() => openEdit(category)}
                    >
                      <Pencil aria-hidden="true" />
                    </button>
                    <button
                      className="icon-button"
                      type="button"
                      aria-label={category.is_active ? 'Wyłącz kategorię' : 'Włącz kategorię'}
                      title={category.is_active ? 'Wyłącz' : 'Włącz'}
                      disabled={updateMutation.isPending}
                      onClick={() => handleToggle(category)}
                    >
                      <Power aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {sheetOpen && (
        <RefCreateSheet
          kind="category"
          householdId={householdId}
          isDesktop={isDesktop}
          onClose={closeSheet}
          editing={editing ? { type: 'category', record: editing } : null}
        />
      )}
    </div>
  )
}
