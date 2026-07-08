import type { Task, TaskType } from './tasks'

export type { TaskType }

export interface TaskSearchFilters {
  query: string
  roomId: string | 'all'
  categoryId: string | 'all'
  taskType: TaskType | 'all'
}

export const EMPTY_SEARCH_FILTERS: TaskSearchFilters = {
  query: '',
  roomId: 'all',
  categoryId: 'all',
  taskType: 'all',
}

export function isSearchActive(filters: TaskSearchFilters): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.roomId !== 'all' ||
    filters.categoryId !== 'all' ||
    filters.taskType !== 'all'
  )
}

export function filterTasks(tasks: Task[], filters: TaskSearchFilters): Task[] {
  const q = filters.query.trim().toLowerCase()
  return tasks.filter((t) => {
    if (t.is_active === false || t.archived_at) return false
    if (q && !t.name.toLowerCase().includes(q) && !(t.description ?? '').toLowerCase().includes(q)) {
      return false
    }
    if (filters.roomId !== 'all' && t.room !== filters.roomId) return false
    if (filters.categoryId !== 'all' && t.category !== filters.categoryId) return false
    if (filters.taskType !== 'all' && t.task_type !== filters.taskType) return false
    return true
  })
}
