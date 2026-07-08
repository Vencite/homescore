import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import type { RecordModel } from 'pocketbase'
import { pb } from './pocketbase'
import type { Task, Room, TaskCategory } from './tasks'
import type { AuthUser } from './homescore'

export type TaskLog = RecordModel & {
  household: string
  task: string
  user: string
  completed_at: string
  points_snapshot: number
  task_name_snapshot: string
  note?: string
  expand?: {
    task?: Task & {
      expand?: {
        room?: Room
        category?: TaskCategory
      }
    }
    user?: AuthUser
  }
}

export type TaskLogInput = {
  household: string
  task: string
  user: string
  completed_at: string
  points_snapshot: number
  task_name_snapshot: string
  note?: string
}

export type TaskLogFilters = {
  user?: string
  task?: string
  room?: string
  dateFrom?: string
  dateTo?: string
}

export type HouseholdMemberUser = RecordModel & {
  household: string
  user: string
  role: 'owner' | 'member'
  active: boolean
  expand?: {
    user?: AuthUser
  }
}

export async function listTaskLogs(
  householdId: string,
  filters: TaskLogFilters = {},
): Promise<TaskLog[]> {
  const parts: string[] = [pb.filter('household = {:householdId}', { householdId })]
  if (filters.user) parts.push(pb.filter('user = {:user}', { user: filters.user }))
  if (filters.task) parts.push(pb.filter('task = {:task}', { task: filters.task }))
  if (filters.room) parts.push(pb.filter('task.room = {:room}', { room: filters.room }))
  if (filters.dateFrom) {
    parts.push(
      pb.filter('completed_at >= {:from}', {
        from: new Date(`${filters.dateFrom}T00:00:00.000Z`),
      }),
    )
  }
  if (filters.dateTo) {
    parts.push(
      pb.filter('completed_at <= {:to}', {
        to: new Date(`${filters.dateTo}T23:59:59.999Z`),
      }),
    )
  }
  return pb.collection('task_logs').getFullList<TaskLog>({
    filter: parts.join(' && '),
    expand: 'task.room,task.category,user',
    sort: '-completed_at,-created',
  })
}

export async function createTaskLog(input: TaskLogInput): Promise<TaskLog> {
  return pb.collection('task_logs').create<TaskLog>(input)
}

export async function deleteTaskLog(id: string): Promise<void> {
  await pb.collection('task_logs').delete(id)
}

export async function listHouseholdMembers(householdId: string): Promise<HouseholdMemberUser[]> {
  return pb.collection('household_members').getFullList<HouseholdMemberUser>({
    filter: pb.filter('household = {:householdId} && active = true', { householdId }),
    expand: 'user',
    sort: 'created',
  })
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
    queryFn: () => listTaskLogs(householdId, filters),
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
    },
  })
}

export function useDeleteTaskLog() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteTaskLog(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: taskLogsKeys.all })
    },
  })
}

export function useHouseholdMembers(householdId: string) {
  return useQuery({
    queryKey: taskLogsKeys.members(householdId),
    queryFn: () => listHouseholdMembers(householdId),
    enabled: Boolean(householdId),
  })
}
