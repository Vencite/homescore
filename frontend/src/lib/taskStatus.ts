export interface TaskStatusInfo {
  status: 'no_history' | 'ok' | 'due' | 'needed' | 'on_demand'
  label: string
  lastCompletedAt: string | null
  lastCompletedBy: string | null
  daysSinceLastDone: number | null
  nextDue: string | null
  daysOverdue: number
}

export function describeLastDone(info: TaskStatusInfo): string {
  const days = info.daysSinceLastDone
  if (days === null) return info.status === 'no_history' ? '' : 'Brak historii'
  const when = days === 0 ? 'Dziś' : days === 1 ? 'Wczoraj' : `${days} dni temu`
  return info.lastCompletedBy ? `${when} · ${info.lastCompletedBy}` : when
}
