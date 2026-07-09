import { addDays, format, startOfWeek } from 'date-fns'
import type { TaskLog } from './taskLogs'
import type { TaskCategory } from './tasks'
import { getMemberColor } from './userDisplay'

export type TaskCategoryKind = TaskCategory['kind']

export const CATEGORY_KINDS: TaskCategoryKind[] = ['cleaning', 'cooking', 'pets', 'other']

export interface WeekDateRange {
  dateFrom: string
  dateTo: string
}

export function getWeekStart(date: Date = new Date()): Date {
  return startOfWeek(date, { weekStartsOn: 1 })
}

export function getNextWeekStart(date: Date = new Date()): Date {
  return addDays(getWeekStart(date), 7)
}

export function getWeekDateRange(date: Date = new Date()): WeekDateRange {
  const start = getWeekStart(date)
  const end = addDays(start, 6)
  return {
    dateFrom: format(start, 'yyyy-MM-dd'),
    dateTo: format(end, 'yyyy-MM-dd'),
  }
}

export function formatWeekRange(date: Date = new Date()): string {
  const start = getWeekStart(date)
  const end = addDays(start, 6)
  return `${format(start, 'dd.MM')} - ${format(end, 'dd.MM')}`
}

export function filterLogsThisWeek(logs: TaskLog[], date: Date = new Date()): TaskLog[] {
  const startMs = getWeekStart(date).getTime()
  const endMs = getNextWeekStart(date).getTime()
  return logs.filter((log) => {
    const ts = new Date(log.completed_at).getTime()
    if (!Number.isFinite(ts)) return false
    return ts >= startMs && ts < endMs
  })
}

export function sumPoints(logs: TaskLog[]): number {
  return logs.reduce((acc, log) => {
    const points = Number(log.points_snapshot)
    return acc + (Number.isFinite(points) ? points : 0)
  }, 0)
}

export function sumCleaningPoints(logs: TaskLog[]): number {
  return logs
    .filter((log) => log.expand?.task?.expand?.category?.kind === 'cleaning')
    .reduce((acc, log) => {
      const points = Number(log.points_snapshot)
      return acc + (Number.isFinite(points) ? points : 0)
    }, 0)
}

export interface UserScore {
  userId: string
  userName: string
  points: number
  tasksCount: number
  color: string
}

export function scorePerUser(
  logs: TaskLog[],
  members: Array<{
    id: string
    user: string
    expand?: { user?: { id?: string; name?: string; email?: string } }
  }>,
): UserScore[] {
  const byUser = new Map<string, UserScore>()

  for (const [index, member] of members.entries()) {
    const userId = member.expand?.user?.id ?? member.user
    if (!userId) continue
    const userName = member.expand?.user?.name?.trim() || member.expand?.user?.email || '—'
    byUser.set(userId, { userId, userName, points: 0, tasksCount: 0, color: getMemberColor(index) })
  }

  for (const log of logs) {
    const userId = log.user
    if (!userId) continue
    const userName = log.expand?.user?.name?.trim() || log.expand?.user?.email || '—'
    const points = Number(log.points_snapshot)
    const safePoints = Number.isFinite(points) ? points : 0
    const existing = byUser.get(userId)
    if (existing) {
      existing.points += safePoints
      existing.tasksCount += 1
    } else {
      byUser.set(userId, {
        userId,
        userName,
        points: safePoints,
        tasksCount: 1,
        color: getMemberColor(byUser.size),
      })
    }
  }

  return Array.from(byUser.values()).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points
    return a.userName.localeCompare(b.userName, 'pl')
  })
}

export interface CategoryScore {
  kind: TaskCategoryKind
  points: number
  tasksCount: number
}

// Bez snapshotu kategorii w task_logs (etap 7 celowo go nie dodaje) —
// kategoria brana z relacji task → category → kind; brak relacji → „other".
export function scorePerCategory(logs: TaskLog[]): CategoryScore[] {
  const acc = new Map<TaskCategoryKind, CategoryScore>(
    CATEGORY_KINDS.map((kind) => [kind, { kind, points: 0, tasksCount: 0 }]),
  )

  for (const log of logs) {
    const rawKind = log.expand?.task?.expand?.category?.kind
    const kind: TaskCategoryKind = (CATEGORY_KINDS as string[]).includes(rawKind ?? '')
      ? (rawKind as TaskCategoryKind)
      : 'other'
    const bucket = acc.get(kind)!
    const points = Number(log.points_snapshot)
    bucket.points += Number.isFinite(points) ? points : 0
    bucket.tasksCount += 1
  }

  return Array.from(acc.values())
}

export interface GoalProgress {
  targetPoints: number
  currentPoints: number
  percent: number
  remaining: number
  surplus: number
  reached: boolean
}

export function goalProgress(currentPoints: number, targetPoints: number): GoalProgress {
  const target = Number.isFinite(targetPoints) && targetPoints > 0 ? targetPoints : 0
  const current = Number.isFinite(currentPoints) ? currentPoints : 0
  const percent = target > 0 ? Math.min(100, (current / target) * 100) : 0
  const remaining = target > 0 ? Math.max(0, target - current) : 0
  const surplus = target > 0 ? Math.max(0, current - target) : 0
  return {
    targetPoints: target,
    currentPoints: current,
    percent,
    remaining,
    surplus,
    reached: target > 0 && current >= target,
  }
}

export function formatPoints(points: number): string {
  const safe = Number.isFinite(points) ? points : 0
  return Number.isInteger(safe) ? String(safe) : String(Number(safe.toFixed(2)))
}
