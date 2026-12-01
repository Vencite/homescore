import type { Task } from './tasks'

export function normalizeTaskName(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl')
}

export function matchesTask(task: Task, query: string) {
  const term = normalizeTaskName(query)
  return [task.name, task.aliases ?? '', task.description ?? ''].some((value) =>
    normalizeTaskName(value).includes(term),
  )
}
