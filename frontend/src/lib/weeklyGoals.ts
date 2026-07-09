import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import type { RecordModel } from 'pocketbase'
import { pb } from './pocketbase'

export type WeeklyGoal = RecordModel & {
  household: string
  week_start: string
  target_points: number
  created: string
  updated: string
}

export type WeeklyGoalInput = {
  household: string
  week_start: string
  target_points: number
}

export function toPocketBaseWeekStart(weekStart: string): string {
  return weekStart.includes(' ') ? weekStart : `${weekStart} 00:00:00.000Z`
}

export function toWeekStartKey(value: string): string {
  return value.slice(0, 10)
}

export async function getWeeklyGoal(
  householdId: string,
  weekStart: string,
): Promise<WeeklyGoal | null> {
  const pbWeekStart = toPocketBaseWeekStart(weekStart)
  const list = await pb.collection('weekly_goals').getFullList<WeeklyGoal>({
    filter: pb.filter('household = {:householdId} && week_start = {:weekStart}', {
      householdId,
      weekStart: pbWeekStart,
    }),
    limit: 1,
  })
  return list[0] ?? null
}

export async function upsertWeeklyGoal(input: WeeklyGoalInput): Promise<WeeklyGoal> {
  const weekStart = toPocketBaseWeekStart(input.week_start)
  const existing = await getWeeklyGoal(input.household, weekStart)
  if (existing) {
    return pb.collection('weekly_goals').update<WeeklyGoal>(existing.id, {
      household: input.household,
      week_start: weekStart,
      target_points: input.target_points,
    })
  }
  return pb.collection('weekly_goals').create<WeeklyGoal>({
    ...input,
    week_start: weekStart,
  })
}

export const weeklyGoalsKeys = {
  all: ['weeklyGoals'] as const,
  detail: (householdId: string, weekStart: string) =>
    ['weeklyGoals', 'detail', householdId, weekStart] as const,
}

export function useWeeklyGoal(
  householdId: string,
  weekStart: string,
  options?: Omit<UseQueryOptions<WeeklyGoal | null>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: weeklyGoalsKeys.detail(householdId, weekStart),
    queryFn: () => getWeeklyGoal(householdId, weekStart),
    enabled: Boolean(householdId) && Boolean(weekStart),
    ...options,
  })
}

export function useUpsertWeeklyGoal(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Omit<WeeklyGoalInput, 'household'>) =>
      upsertWeeklyGoal({ ...input, household: householdId }),
    onSuccess: (_saved, input) => {
      void queryClient.invalidateQueries({
        queryKey: weeklyGoalsKeys.detail(householdId, toWeekStartKey(input.week_start)),
      })
    },
  })
}
