import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import type { RecordModel } from 'pocketbase'
import { pb } from './pocketbase'
import { getWeekDateRange } from './weekScore'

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

export async function getWeeklyGoal(
  householdId: string,
  weekStart: string,
): Promise<WeeklyGoal | null> {
  const list = await pb.collection('weekly_goals').getFullList<WeeklyGoal>({
    filter: pb.filter('household = {:householdId} && week_start = {:weekStart}', {
      householdId,
      weekStart,
    }),
    limit: 1,
  })
  return list[0] ?? null
}

export async function upsertWeeklyGoal(input: WeeklyGoalInput): Promise<WeeklyGoal> {
  const existing = await getWeeklyGoal(input.household, input.week_start)
  if (existing) {
    return pb.collection('weekly_goals').update<WeeklyGoal>(existing.id, {
      household: input.household,
      target_points: input.target_points,
    })
  }
  return pb.collection('weekly_goals').create<WeeklyGoal>(input)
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
  const { dateFrom } = getWeekDateRange()
  return useMutation({
    mutationFn: (input: Omit<WeeklyGoalInput, 'household'>) =>
      upsertWeeklyGoal({ ...input, household: householdId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: weeklyGoalsKeys.detail(householdId, dateFrom),
      })
    },
  })
}
