import type { Task } from './tasks'

export function normalizeTaskName(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl')
}

function searchable(value: string) {
  return normalizeTaskName(value).normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ł', 'l')
}

export function rankTaskMatch(task: Pick<Task, 'name' | 'aliases' | 'description'>, query: string) {
  const term = searchable(query)
  if (!term) return 1
  const name = searchable(task.name)
  if (name === term) return 5
  if (name.startsWith(term)) return 4
  if (name.includes(term)) return 3
  const words = term.split(' ')
  if (words.every((word) => name.includes(word))) return 3
  const aliases = searchable(task.aliases ?? '')
  if (words.every((word) => aliases.includes(word))) return 2
  const description = searchable(task.description ?? '')
  return words.every((word) => [name, aliases, description].some((field) => field.includes(word))) ? 1 : 0
}

export function matchesTask(task: Task, query: string) {
  return rankTaskMatch(task, query) > 0
}

export function rankCatalog(tasks: Task[], search: string) {
  return tasks.map((task) => ({ task, rank: rankTaskMatch(task, search) }))
    .filter(({ rank }) => rank > 0)
    .sort((a, b) => b.rank - a.rank || a.task.name.localeCompare(b.task.name) || a.task.id.localeCompare(b.task.id))
    .map(({ task }) => task)
}
