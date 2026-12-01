import { format, parseISO, addDays, startOfWeek, subDays } from 'date-fns'

export function monday(day: string) {
  return format(startOfWeek(parseISO(day), { weekStartsOn: 1 }), 'yyyy-MM-dd')
}

export function range(week: string) {
  const start = parseISO(week)
  return `${format(start, 'dd.MM.yyyy')} – ${format(addDays(start, 6), 'dd.MM.yyyy')}`
}

export function relativeDay(date: string, today?: string) {
  if (date === today) return 'Dzisiaj'
  if (today && date === format(subDays(parseISO(today), 1), 'yyyy-MM-dd')) return 'Wczoraj'
  return format(parseISO(date), 'dd.MM.yyyy')
}
