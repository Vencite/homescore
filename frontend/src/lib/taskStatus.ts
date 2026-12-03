import { i18n, translate } from '../locales/language'

export interface TaskStatusInfo {
  status: 'no_history' | 'ok' | 'due' | 'needed' | 'on_demand' | 'outside_season'
  label: string
  lastCompletedAt: string | null
  lastCompletedBy: string | null
  daysSinceLastDone: number | null
  nextDue: string | null
  daysOverdue: number
  coveredBy?: string
}

export function describeLastDone(info: TaskStatusInfo): string {
  if (info.status === 'outside_season') return translate('workload.outsideSeason')
  const days = info.daysSinceLastDone
  if (days === null) return info.status === 'no_history' ? '' : translate('taskStatus.noHistory')
  const when = days === 0 ? translate('date.today') : days === 1 ? translate('date.yesterday') : i18n.t('date.daysAgo', { count: days })
  if (info.coveredBy) return i18n.t('workload.coveredBy', { when, name: info.coveredBy })
  return info.lastCompletedBy ? `${when} · ${info.lastCompletedBy}` : when
}
