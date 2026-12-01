import { eachDayOfInterval, format, parseISO } from 'date-fns'
import { pl } from 'date-fns/locale'
import type { ScoreSummary } from './weekScore'

export interface DayPoint {
  date: string
  label: string
  points: number
  tasks: number
}

export function getMonthChart(scores: ScoreSummary) {
  const start = parseISO(scores.month)
  const daily: DayPoint[] = eachDayOfInterval({ start, end: parseISO(scores.monthEnd) })
    .map((day) => {
      const date = format(day, 'yyyy-MM-dd')
      return {
        date,
        label: format(day, 'd'),
        points: scores.daily[date]?.points ?? 0,
        tasks: scores.daily[date]?.tasksCount ?? 0,
      }
    })
  const bestDay = daily.reduce<number | null>(
    (best, day) => day.tasks ? Math.max(best ?? 0, day.points) : best,
    null,
  )
  return { label: format(start, 'LLLL yyyy', { locale: pl }), daily, bestDay }
}
