import type { Task } from './tasks'

export const groupKeys = ['none', 'room', 'category', 'status', 'cadence'] as const
export const sortKeys = ['default', 'name', 'points', 'last', 'next', 'duration'] as const
export type CatalogView = {
  group: typeof groupKeys[number]
  sort: typeof sortKeys[number]
  direction: 'asc' | 'desc'
  density: 'standard' | 'compact'
}

export const standardView: CatalogView = { group: 'none', sort: 'default', direction: 'asc', density: 'standard' }

export function readCatalogView(raw: string | null): CatalogView {
  if (!raw) return standardView
  try {
    const value = JSON.parse(raw)
    if (value && groupKeys.includes(value.group) && sortKeys.includes(value.sort) &&
      ['asc', 'desc'].includes(value.direction) && ['standard', 'compact'].includes(value.density)) {
      return { group: value.group, sort: value.sort, direction: value.direction, density: value.density }
    }
  } catch {
    // Older or corrupted preferences fall back to the catalog defaults.
  }
  return standardView
}

export function sortCatalog(tasks: Task[], view: CatalogView, locale: string) {
  if (view.sort === 'default') return tasks
  function key(task: Task) {
    switch (view.sort) {
      case 'name': return task.name
      case 'points': return task.points
      case 'last': return task.statusInfo.lastCompletedAt
      case 'next': return task.statusInfo.nextDue
      case 'duration': return task.estimated_minutes || null
      default: return null
    }
  }
  return [...tasks].sort((a, b) => {
    const first = key(a)
    const second = key(b)
    if (first === null || second === null) return Number(first === null) - Number(second === null) || a.id.localeCompare(b.id)
    const order = typeof first === 'number' && typeof second === 'number'
      ? first - second : String(first).localeCompare(String(second), locale)
    return order * (view.direction === 'asc' ? 1 : -1) || a.id.localeCompare(b.id)
  })
}

export function groupRows<Row>(
  rows: Row[],
  describe: (row: Row) => { id: string; label: string; order: number },
  locale: string,
) {
  const groups = new Map<string, { id: string; label: string; order: number; rows: Row[] }>()
  for (const row of rows) {
    const group = describe(row)
    if (!groups.has(group.id)) groups.set(group.id, { ...group, rows: [] })
    groups.get(group.id)!.rows.push(row)
  }
  return [...groups.values()].sort((a, b) =>
    (a.order === b.order ? 0 : a.order - b.order) || a.label.localeCompare(b.label, locale) || a.id.localeCompare(b.id))
}
