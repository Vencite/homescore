import { addDays, format, startOfWeek, startOfMonth, endOfMonth, isWithinInterval, parseISO } from 'date-fns'
import { pl } from 'date-fns/locale'
import type { TaskLog } from './taskLogs'
import type { Task, Room } from './tasks'
import type { TaskStatusInfo } from './taskStatus'
import { getRoomStatusSummary, type RoomStatusInfo } from './roomStatus'
import { getWeekDateRange, type UserScore } from './weekScore'

export interface DayPoint {
  date: string // yyyy-MM-dd
  label: string // e.g. "Pn"
  points: number
  tasks: number
}

const WEEKDAY_LABELS = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd']

// Punkty dzień po dniu dla tygodnia zawierającego `now`. Poniedziałek–niedziela.
export function getWeekDailyPoints(logs: TaskLog[], now: Date = new Date()): DayPoint[] {
  const start = startOfWeek(now, { weekStartsOn: 1 })
  const days: DayPoint[] = []
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i)
    days.push({
      date: format(d, 'yyyy-MM-dd'),
      label: WEEKDAY_LABELS[i],
      points: 0,
      tasks: 0,
    })
  }
  const byDate = new Map(days.map((d) => [d.date, d]))
  for (const log of logs) {
    const day = log.completed_at?.slice(0, 10)
    if (!day) continue
    const bucket = byDate.get(day)
    if (!bucket) continue
    bucket.points += Number.isFinite(log.points_snapshot) ? log.points_snapshot : 0
    bucket.tasks += 1
  }
  return days
}

export interface MonthSummary {
  monthLabel: string
  totalPoints: number
  tasksCount: number
  bestDay: { date: string; points: number } | null
  daily: DayPoint[]
}

// Podsumowanie bieżącego miesiąca: suma, liczba zadań, najlepszy dzień, wykres dzienny.
export function getMonthSummary(logs: TaskLog[], now: Date = new Date()): MonthSummary {
  const start = startOfMonth(now)
  const end = endOfMonth(now)
  const interval = { start, end }
  const dailyMap = new Map<string, { points: number; tasks: number }>()

  let totalPoints = 0
  let tasksCount = 0
  for (const log of logs) {
    const ts = log.completed_at ? parseISO(log.completed_at) : null
    if (!ts || !isWithinInterval(ts, interval)) continue
    const day = format(ts, 'yyyy-MM-dd')
    const p = Number.isFinite(log.points_snapshot) ? log.points_snapshot : 0
    totalPoints += p
    tasksCount += 1
    const cur = dailyMap.get(day) ?? { points: 0, tasks: 0 }
    cur.points += p
    cur.tasks += 1
    dailyMap.set(day, cur)
  }

  let bestDay: MonthSummary['bestDay'] = null
  for (const [date, v] of dailyMap) {
    if (!bestDay || v.points > bestDay.points) bestDay = { date, points: v.points }
  }

  // Daily series across the month for a line chart.
  const daily: DayPoint[] = []
  const cursor = new Date(start)
  let idx = 0
  while (cursor <= end) {
    const date = format(cursor, 'yyyy-MM-dd')
    const v = dailyMap.get(date) ?? { points: 0, tasks: 0 }
    daily.push({ date, label: String(++idx), points: v.points, tasks: v.tasks })
    cursor.setDate(cursor.getDate() + 1)
  }

  return { monthLabel: format(now, 'LLLL yyyy', { locale: pl }), totalPoints, tasksCount, bestDay, daily }
}

export interface TopTask {
  taskId: string
  name: string
  count: number
  points: number
}

// Najczęściej wykonywane zadania w zbiorze logów.
export function getTopTasks(logs: TaskLog[], limit = 5): TopTask[] {
  const acc = new Map<string, TopTask>()
  for (const log of logs) {
    const id = log.task
    const name = log.task_name_snapshot ?? log.expand?.task?.name ?? '—'
    const p = Number.isFinite(log.points_snapshot) ? log.points_snapshot : 0
    const cur = acc.get(id) ?? { taskId: id, name, count: 0, points: 0 }
    cur.count += 1
    cur.points += p
    acc.set(id, cur)
  }
  return Array.from(acc.values())
    .sort((a, b) => b.count - a.count || b.points - a.points)
    .slice(0, limit)
}

// Najbardziej zaniedbane pomieszczenia — używa tej samej logiki statusu.
export function getNeglectedRooms(
  rooms: Room[],
  tasks: Task[],
  statusMap: Map<string, TaskStatusInfo>,
  logs: TaskLog[],
  limit = 5,
): RoomStatusInfo[] {
  const summaries = getRoomStatusSummary(rooms, tasks, statusMap, logs)
  return summaries
    .filter((s) => s.status !== 'ok')
    .slice(0, limit)
}

export interface WeekMemberDayPoint {
  date: string
  label: string
  [userId: string]: string | number
}

// Punkty dzień po dniu w bieżącym tygodniu, rozbite per domownik.
export function getWeekMemberDailyPoints(logs: TaskLog[], members: UserScore[]): WeekMemberDayPoint[] {
  const { dateFrom } = getWeekDateRange()
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(new Date(`${dateFrom}T00:00:00`), index)
    return { date: format(date, 'yyyy-MM-dd'), label: format(date, 'EEE', { locale: pl }) }
  })
  return days.map((day) => {
    const row: WeekMemberDayPoint = { date: day.date, label: day.label }
    for (const member of members) row[member.userId] = 0
    for (const log of logs) {
      if (log.completed_at.slice(0, 10) !== day.date) continue
      row[log.user] = Number(row[log.user] ?? 0) + Number(log.points_snapshot || 0)
    }
    return row
  })
}
