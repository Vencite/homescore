import { eachDayOfInterval, format, parseISO } from 'date-fns'
import { pl } from 'date-fns/locale'
import type { ScoreSummary, UserScore } from './weekScore'

export interface DayPoint {
  date: string
  label: string
  points: number
  tasks: number
}

export interface WeekMemberDayPoint {
  date: string
  label: string
  [userId: string]: string | number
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

export function getWeekChart(scores: ScoreSummary, members: UserScore[]): WeekMemberDayPoint[] {
  return eachDayOfInterval({ start: parseISO(scores.weekStart), end: parseISO(scores.weekEnd) })
    .map((day) => {
      const date = format(day, 'yyyy-MM-dd')
      const row: WeekMemberDayPoint = { date, label: format(day, 'EEE', { locale: pl }) }
      for (const member of members) row[member.userId] = scores.daily[date]?.members[member.userId] ?? 0
      return row
    })
}
