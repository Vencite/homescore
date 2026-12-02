import { i18n, translate } from '../locales/language'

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
  if (days === null) return info.status === 'no_history' ? '' : translate('taskStatus.noHistory')
  const when = days === 0 ? translate('date.today') : days === 1 ? translate('date.yesterday') : i18n.t('date.daysAgo', { count: days })
  return info.lastCompletedBy ? `${when} · ${info.lastCompletedBy}` : when
}
