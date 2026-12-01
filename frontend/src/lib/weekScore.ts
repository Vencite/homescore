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

export interface ScoreSummary {
  additionalPoints: Record<string, number | undefined>
  excludedCategory: string
  excludedCategoryName: string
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

export function formatPoints(points: number): string {
  return String(Number(points.toFixed(2)))
}
