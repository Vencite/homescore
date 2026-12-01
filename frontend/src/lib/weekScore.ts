import { useQuery } from '@tanstack/react-query'
import type { TaskCategory } from './tasks'
import { api } from './api'

export type TaskCategoryKind = TaskCategory['kind']
export const CATEGORY_KINDS: TaskCategoryKind[] = ['cleaning', 'cooking', 'pets', 'other']

export interface Score {
  points: number
  goalPoints: number
  withoutCooking: number
  tasksCount: number
}

export interface UserScore extends Pick<Score, 'points' | 'tasksCount'> {
  userId: string
  userName: string
  color: string
}

export interface CategoryScore extends Pick<Score, 'points' | 'tasksCount'> {
  kind: TaskCategoryKind
}

export interface ScoreSummary {
  today: string
  weekStart: string
  weekEnd: string
  month: string
  monthEnd: string
  week: Score
  monthly: Score
  members: Record<string, Score | undefined>
  categories: Partial<Record<TaskCategoryKind, Score>>
  daily: Record<string, (Score & { members: Record<string, number> }) | undefined>
  topTasks: { taskId: string; name: string; count: number; points: number }[]
  target: number | null
}

export function useScores(week?: string) {
  return useQuery({
    queryKey: ['scores', week],
    queryFn: () => api<ScoreSummary>(week ? '/scores?week=' + encodeURIComponent(week) : '/scores'),
  })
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
  return {
    targetPoints,
    currentPoints,
    percent: targetPoints > 0 ? Math.min(100, (currentPoints / targetPoints) * 100) : 0,
    remaining: Math.max(0, targetPoints - currentPoints),
    surplus: Math.max(0, currentPoints - targetPoints),
    reached: targetPoints > 0 && currentPoints >= targetPoints,
  }
}

export function formatPoints(points: number): string {
  return String(Number(points.toFixed(2)))
}
