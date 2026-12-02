import { format, parseISO, addDays, startOfWeek, subDays } from 'date-fns'

import { formattingLocale, translate } from '../locales/language'

export function displayDate(date: string) {
  return parseISO(date).toLocaleDateString(formattingLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function monday(day: string) {
  return format(startOfWeek(parseISO(day), { weekStartsOn: 1 }), 'yyyy-MM-dd')
}

export function range(week: string) {
  const start = parseISO(week)
  return `${displayDate(week)} – ${displayDate(format(addDays(start, 6), 'yyyy-MM-dd'))}`
}

export function relativeDay(date: string, today?: string) {
  if (date === today) return translate('date.today')
  if (today && date === format(subDays(parseISO(today), 1), 'yyyy-MM-dd')) return translate('date.yesterday')
  return displayDate(date)
}
