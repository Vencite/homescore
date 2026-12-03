import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from './api'

type WeeklyGoalInput = {
  week_start: string
  target_points: number
}

export function useUpsertWeeklyGoal() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: WeeklyGoalInput) =>
      api('/weekly-goals/' + encodeURIComponent(input.week_start), 'PUT', {
        target_points: input.target_points,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['scores'] })
      void queryClient.invalidateQueries({ queryKey: ['workload'] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
    },
  })
}
