import { useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import type { Task, Room, TaskCategory, TaskType } from '../lib/tasks'
import { taskTypeLabels } from '../lib/tasks'
import { filterTasks, isSearchActive, EMPTY_SEARCH_FILTERS, type TaskSearchFilters } from '../lib/taskSearch'
import { buildTaskStatusMap, describeLastDone, getTodayLogId, TASK_STATUS_LABELS } from '../lib/taskStatus'
import type { TaskLog } from '../lib/taskLogs'
import { formatPoints } from '../lib/weekScore'
import { CompleteButton } from './CompleteButton'

interface TaskSearchBoxProps {
  householdId: string
  userId: string
  tasks: Task[]
  rooms: Room[]
  categories: TaskCategory[]
  logs: TaskLog[]
  pendingId: string | null
  undoPendingId: string | null
  onComplete: (task: Task) => void
  onUndo: (task: Task) => void
  onNavigate: (path: string) => void
}

export function TaskSearchBox({
  tasks,
  rooms,
  categories,
  logs,
  pendingId,
  undoPendingId,
  onComplete,
  onUndo,
}: TaskSearchBoxProps) {
  const [filters, setFilters] = useState<TaskSearchFilters>(EMPTY_SEARCH_FILTERS)
  const active = isSearchActive(filters)
  const statusMap = useMemo(() => buildTaskStatusMap(tasks, logs), [tasks, logs])
  const results = useMemo(() => filterTasks(tasks, filters), [tasks, filters])

  const popular = useMemo(() => {
    if (active) return []
    // ponytail: cheap "popular" = quick active tasks, max 5. No extra query.
    return tasks
      .filter((t) => t.is_active !== false && !t.archived_at && t.task_type === 'quick')
      .slice(0, 5)
  }, [tasks, active])

  const shown = active ? results : popular

  return (
    <section className="task-search" aria-label="Wyszukiwarka zadań">
      <div className="task-search-input">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          inputMode="search"
          placeholder="Szukaj zadania po nazwie…"
          value={filters.query}
          onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
          aria-label="Szukaj zadania"
        />
        {filters.query ? (
          <button
            type="button"
            className="icon-button"
            aria-label="Wyczyść"
            onClick={() => setFilters((f) => ({ ...f, query: '' }))}
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="task-search-filters">
        <label>
          Pomieszczenie
          <select
            value={filters.roomId}
            onChange={(e) => setFilters((f) => ({ ...f, roomId: e.target.value }))}
          >
            <option value="all">Wszystkie</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        <label>
          Kategoria
          <select
            value={filters.categoryId}
            onChange={(e) => setFilters((f) => ({ ...f, categoryId: e.target.value }))}
          >
            <option value="all">Wszystkie</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label>
          Rozmiar
          <select
            value={filters.taskType}
            onChange={(e) => setFilters((f) => ({ ...f, taskType: e.target.value as TaskType | 'all' }))}
          >
            <option value="all">Wszystkie</option>
            {(Object.keys(taskTypeLabels) as TaskType[]).map((tt) => (
              <option key={tt} value={tt}>{taskTypeLabels[tt]}</option>
            ))}
          </select>
        </label>
      </div>

      {shown.length > 0 ? (
        <ul className="task-list task-search-results" aria-label="Wyniki wyszukiwania">
          {shown.map((task) => {
            const info = statusMap.get(task.id)
            const todayLogId = getTodayLogId(task.id, logs)
            return (
              <li key={task.id} className="task-item today-item">
                <div className="task-main">
                  <div className="task-headline">
                    <h3>{task.name}</h3>
                    <span className="points-pill">{formatPoints(task.points)} pkt</span>
                    {info ? (
                      <span className={`status-pill status-${info.status}`}>
                        {TASK_STATUS_LABELS[info.status]}
                      </span>
                    ) : null}
                  </div>
                  <ul className="task-meta">
                    {task.expand?.room ? <li>{task.expand.room.name}</li> : null}
                    {task.expand?.category ? <li>{task.expand.category.name}</li> : null}
                    <li>{taskTypeLabels[task.task_type]}</li>
                    {info ? <li>· {describeLastDone(info)}</li> : null}
                  </ul>
                </div>
                <div className="task-actions">
                  <CompleteButton
                    task={task}
                    done={Boolean(todayLogId)}
                    pending={pendingId === task.id}
                    undoPending={undoPendingId === todayLogId}
                    onDone={onComplete}
                    onUndo={onUndo}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      ) : active ? (
        <p className="widget-empty task-search-empty">Nic nie pasuje do wyszukiwania.</p>
      ) : (
        <p className="widget-empty task-search-hint">Wpisz nazwę albo wybierz filtr, aby znaleźć zadanie.</p>
      )}
    </section>
  )
}
