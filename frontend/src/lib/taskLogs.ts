import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import { api } from './api'
import type { Task, Room, TaskCategory } from './tasks'
import type { AuthUser } from './homescore'

export type TaskLog = {
  id: string
  task: string
  user: string
  completed_at: string
  is_today: boolean
  is_mine: boolean
  points_snapshot: number
  task_name_snapshot: string
  note?: string
  expand?: {
    task?: Pick<Task, 'id' | 'name' | 'room' | 'category'> & {
      expand?: {
        room?: Pick<Room, 'id' | 'name' | 'icon'>
        category?: Pick<TaskCategory, 'id' | 'name' | 'kind'>
      }
    }
    user?: AuthUser
  }
}

export type TaskLogInput = {
  task: string
  completed_at?: string
  note?: string
}

export type TaskLogFilters = {
  user?: string
  task?: string
  room?: string
  dateFrom?: string
  dateTo?: string
}

export type HouseholdMemberUser = {
  id: string
  household: string
  user: string
  role: 'owner' | 'member'
  active: boolean
  expand?: {
    user?: AuthUser
  }
}

export function listTaskLogs(filters: TaskLogFilters = {}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value) query.set(key, value)
  }
  return api<TaskLog[]>('/completions?' + query)
}

export function createTaskLog(input: TaskLogInput) {
  return api<TaskLog>('/completions', 'POST', input)
}

export function deleteTaskLog(id: string) {
  return api('/completions/' + encodeURIComponent(id), 'DELETE')
}

function listHouseholdMembers() {
  return api<HouseholdMemberUser[]>('/members')
}

export const taskLogsKeys = {
  all: ['taskLogs'] as const,
  list: (householdId: string, filters: TaskLogFilters) =>
    ['taskLogs', 'list', householdId, filters] as const,
  members: (householdId: string) => ['taskLogs', 'members', householdId] as const,
}

export function useTaskLogs(
  householdId: string,
  filters: TaskLogFilters = {},
  options?: Omit<UseQueryOptions<TaskLog[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: taskLogsKeys.list(householdId, filters),
    queryFn: () => listTaskLogs(filters),
    enabled: Boolean(householdId),
    ...options,
  })
}

export function useCreateTaskLog() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: TaskLogInput) => createTaskLog(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: taskLogsKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list'] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['scores'] })
    },
  })
}

export function useDeleteTaskLog() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteTaskLog(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: taskLogsKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list'] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['scores'] })
    },
  })
}

export function useHouseholdMembers(householdId: string) {
  return useQuery({
    queryKey: taskLogsKeys.members(householdId),
    queryFn: listHouseholdMembers,
    enabled: Boolean(householdId),
  })
}
