import { useMemo, useState } from 'react'
import { ArchiveRestore, ListChecks, Pencil, Plus, Search, Tag, DoorOpen } from 'lucide-react'
import {
  categoryKindLabels,
  describeInterval,
  taskTypeLabels,
  useCategories,
  useRooms,
  useTasks,
  useToggleTaskActive,
  type Task,
  type TaskType,
} from '../lib/tasks'
import { useTaskLogs } from '../lib/taskLogs'
import {
  buildTaskStatusMap,
  describeLastDone,
  type TaskStatus,
} from '../lib/taskStatus'
import { TaskFormSheet } from './TaskFormSheet'
import { RefCreateSheet } from './RefCreateSheet'

type TaskCatalogProps = {
  householdId: string
  userId: string
  isDesktop: boolean
}

type TaskFilter = '' | TaskType
type RefKind = 'room' | 'category'
type StatusFilter = '' | TaskStatus

export function TaskCatalog({ householdId, userId, isDesktop }: TaskCatalogProps) {
  const [search, setSearch] = useState('')
  const [roomFilter, setRoomFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState<TaskFilter>('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('')
  const [showArchived, setShowArchived] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [refSheet, setRefSheet] = useState<RefKind | null>(null)
  const [reopenTaskAfterRef, setReopenTaskAfterRef] = useState(false)

  const tasksQuery = useTasks(householdId, true)
  const logsQuery = useTaskLogs(householdId, {})
  const roomsQuery = useRooms(householdId)
  const categoriesQuery = useCategories(householdId)
  const toggleMutation = useToggleTaskActive(householdId)

  const rooms = roomsQuery.data ?? []
  const categories = categoriesQuery.data ?? []
  const allTasks = tasksQuery.data ?? []
  const logs = logsQuery.data ?? []

  const statusMap = useMemo(
    () => buildTaskStatusMap(allTasks, logs),
    [allTasks, logs],
  )

  const roomNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const room of rooms) map.set(room.id, room.name)
    for (const task of allTasks) {
      if (task.expand?.room && !map.has(task.room)) map.set(task.room, task.expand.room.name)
    }
    return map
  }, [rooms, allTasks])

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const category of categories) map.set(category.id, category.name)
    for (const task of allTasks) {
      if (task.expand?.category && !map.has(task.category)) {
        map.set(task.category, task.expand.category.name)
      }
    }
    return map
  }, [categories, allTasks])

  const visibleTasks = useMemo(() => {
    const term = search.trim().toLowerCase()
    return allTasks
      .filter((task) => (showArchived ? true : task.is_active))
      .filter((task) => (roomFilter ? task.room === roomFilter : true))
      .filter((task) => (categoryFilter ? task.category === categoryFilter : true))
      .filter((task) => (typeFilter ? task.task_type === typeFilter : true))
      .filter((task) =>
        statusFilter
          ? statusMap.get(task.id)?.status === statusFilter && task.is_active
          : true,
      )
      .filter((task) =>
        term
          ? task.name.toLowerCase().includes(term) ||
            (task.description?.toLowerCase().includes(term) ?? false)
          : true,
      )
      .sort((a, b) => {
        if (a.is_active !== b.is_active) return a.is_active ? -1 : 1
        return a.name.localeCompare(b.name, 'pl')
      })
  }, [allTasks, showArchived, roomFilter, categoryFilter, typeFilter, statusFilter, search, statusMap])

  const hasAnyTasks = allTasks.length > 0
  const hasActiveTasks = allTasks.some((task) => task.is_active)

  const openCreate = () => {
    setEditingTask(null)
    setSheetOpen(true)
  }

  const openEdit = (task: Task) => {
    setEditingTask(task)
    setSheetOpen(true)
  }

  const closeSheet = () => {
    setSheetOpen(false)
    setEditingTask(null)
  }

  const handleToggle = (task: Task) => {
    toggleMutation.mutate({ taskId: task.id, active: !task.is_active })
  }

  const handleRequestCreateRef = (kind: RefKind) => {
    setReopenTaskAfterRef(true)
    setSheetOpen(false)
    setRefSheet(kind)
  }

  const handleRefCreated = () => {
    setRefSheet(null)
    if (reopenTaskAfterRef) {
      setReopenTaskAfterRef(false)
      setSheetOpen(true)
    }
  }

  const closeRefSheet = () => {
    setRefSheet(null)
    setReopenTaskAfterRef(false)
  }

  return (
    <div className="task-catalog">
      <div className="catalog-toolbar">
        <label className="search-field">
          <Search aria-hidden="true" />
          <input
            type="search"
            placeholder="Szukaj nazwy lub opisu…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <button className="primary-button catalog-add" type="button" onClick={openCreate}>
          <Plus aria-hidden="true" />
          <span>Dodaj zadanie</span>
        </button>
      </div>

      {hasAnyTasks ? (
        <div className="catalog-filters">
          <label className="filter-field">
            <span>Pomieszczenie</span>
            <select value={roomFilter} onChange={(event) => setRoomFilter(event.target.value)}>
              <option value="">Wszystkie</option>
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            <span>Kategoria</span>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
              <option value="">Wszystkie</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            <span>Typ</span>
            <select
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as TaskFilter)}
            >
              <option value="">Wszystkie</option>
              {(Object.keys(taskTypeLabels) as TaskType[]).map((value) => (
                <option key={value} value={value}>
                  {taskTypeLabels[value]}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            <span>Status (aktywne)</span>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            >
              <option value="">Wszystkie</option>
              <option value="no_history">brak historii</option>
              <option value="ok">ok</option>
              <option value="soon">zbliża się</option>
              <option value="should_do">warto zrobić</option>
              <option value="overdue">zaległe</option>
              <option value="very_overdue">mocno zaległe</option>
            </select>
          </label>
          <label className="checkbox-field catalog-archive-toggle">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => setShowArchived(event.target.checked)}
            />
            Pokaż zarchiwizowane
          </label>
        </div>
      ) : null}

      {tasksQuery.isLoading ? (
        <p className="catalog-status">Ładowanie zadań…</p>
      ) : tasksQuery.isError ? (
        <p className="form-error">Nie udało się pobrać zadań.</p>
      ) : !hasAnyTasks ? (
        <article className="info-card catalog-empty">
          <ListChecks aria-hidden="true" />
          <h3>Brak zadań w katalogu</h3>
          <p>
            {rooms.length === 0 || categories.length === 0
              ? 'Dodaj pomieszczenie i kategorię, żeby stworzyć pierwsze zadanie.'
              : 'Dodaj pierwsze zadanie, żeby pojawiło się w katalogu.'}
          </p>
          {rooms.length === 0 || categories.length === 0 ? (
            <div className="catalog-empty-actions">
              {rooms.length === 0 ? (
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => setRefSheet('room')}
                >
                  <DoorOpen aria-hidden="true" />
                  <span>Dodaj pierwsze pomieszczenie</span>
                </button>
              ) : null}
              {categories.length === 0 ? (
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => setRefSheet('category')}
                >
                  <Tag aria-hidden="true" />
                  <span>Dodaj pierwszą kategorię</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </article>
      ) : visibleTasks.length === 0 ? (
        <article className="info-card catalog-empty">
          <ListChecks aria-hidden="true" />
          <h3>Brak wyników</h3>
          <p>Żadne zadanie nie pasuje do wybranych filtrów.</p>
        </article>
      ) : (
        <ul className="task-list" aria-label="Lista zadań">
          {visibleTasks.map((task) => {
            const typeName = taskTypeLabels[task.task_type]
            const roomName = roomNameById.get(task.room) ?? '—'
            const categoryName = categoryNameById.get(task.category) ?? '—'
            const interval = describeInterval(task.interval_days)
            const category = categories.find((entry) => entry.id === task.category)
            const kindLabel = category ? categoryKindLabels[category.kind] : null
            const statusInfo = statusMap.get(task.id)
            const showActiveStatus = task.is_active && statusInfo

            return (
              <li
                key={task.id}
                className={task.is_active ? 'task-item' : 'task-item is-archived'}
              >
                <div className="task-main">
                  <div className="task-headline">
                    <h3>{task.name}</h3>
                    <span className="points-pill">{task.points} pkt</span>
                    {showActiveStatus && statusInfo ? (
                      <span
                        className={`status-pill status-${statusInfo.status}`}
                        aria-label={`Status: ${statusInfo.label}`}
                      >
                        {statusInfo.label}
                      </span>
                    ) : null}
                  </div>
                  {task.description ? <p className="task-description">{task.description}</p> : null}
                  <ul className="task-meta">
                    <li>{roomName}</li>
                    <li aria-hidden="true">·</li>
                    <li>
                      {categoryName}
                      {kindLabel ? <span className="task-kind"> · {kindLabel}</span> : null}
                    </li>
                    <li aria-hidden="true">·</li>
                    <li>{typeName}</li>
                    <li aria-hidden="true">·</li>
                    <li>{interval}</li>
                    <li aria-hidden="true">·</li>
                    <li>
                      {statusInfo
                        ? describeLastDone(statusInfo)
                        : 'brak historii'}
                    </li>
                  </ul>
                </div>
                <div className="task-actions">
                  <button
                    className="icon-button"
                    type="button"
                    aria-label="Edytuj zadanie"
                    title="Edytuj"
                    onClick={() => openEdit(task)}
                  >
                    <Pencil aria-hidden="true" />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={task.is_active ? 'Archiwizuj zadanie' : 'Przywróć zadanie'}
                    title={task.is_active ? 'Archiwizuj' : 'Przywróć'}
                    disabled={toggleMutation.isPending}
                    onClick={() => handleToggle(task)}
                  >
                    <ArchiveRestore aria-hidden="true" />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {hasActiveTasks ? null : hasAnyTasks ? (
        <p className="catalog-status">Wszystkie zadania są zarchiwizowane.</p>
      ) : null}

      <TaskFormSheet
        open={sheetOpen}
        householdId={householdId}
        userId={userId}
        isDesktop={isDesktop}
        task={editingTask}
        onClose={closeSheet}
        onRequestCreateRef={handleRequestCreateRef}
      />

      <RefCreateSheet
        open={refSheet !== null}
        kind={refSheet ?? 'room'}
        householdId={householdId}
        isDesktop={isDesktop}
        onClose={closeRefSheet}
        onCreated={handleRefCreated}
      />
    </div>
  )
}
