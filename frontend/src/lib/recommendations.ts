import { useQuery } from '@tanstack/react-query'
import { api } from './api'
import type { Task } from './tasks'

export type TimeLimit = '' | '5' | '15' | '30'

export function useRecommendations(minutes: TimeLimit) {
  return useQuery({
    queryKey: ['recommendations', minutes],
    queryFn: () => api<{ task: Task; reasons: string[] }[]>('/recommendations?minutes=' + minutes),
  })
}
