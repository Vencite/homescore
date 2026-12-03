import { useContext } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import { api, ApiError, ApiUserContext, getApiUser } from './api'
import type { Task, Room, TaskCategory } from './tasks'
import type { AuthUser } from './homescore'

export type TaskLog = {
  id: string
  task: string | null
  week_start: string
  planned: boolean
  counts_toward_goal: boolean
  user: string
  completed_at: string
  is_today: boolean
  is_mine: boolean
  points_snapshot: number
  task_name_snapshot: string
  note?: string
  expand?: {
    task?: Pick<Task, 'name' | 'category'> & { id: string | null; room: string | null } & {
      expand?: {
        room?: Pick<Room, 'id' | 'name' | 'icon'> | null
        category?: Pick<TaskCategory, 'id' | 'name' | 'kind'>
      }
    }
    user?: AuthUser
  }
}

export type TaskLogInput = {
  recipient?: string
  covered_tasks?: string[]
  reminder?: string
  task?: string
  name?: string
  points?: number
  category?: string
  room?: string
  week_start?: string
  completed_at?: string
  note?: string
}

export type TaskLogFilters = {
  user?: string
  task?: string
  room?: string
  category?: string
  week_start?: string
  dateFrom?: string
  dateTo?: string
  limit?: string
  before?: string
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

const pendingCompletions = new Map<string, { key: string; confirmed: boolean; input: TaskLogInput }>()

export async function createTaskLog(input: TaskLogInput, actor = getApiUser(), confirmEarly = false) {
  const identity = JSON.stringify([actor, input.recipient || '', input.task, input.name, input.points, input.category || '',
    input.room || '', input.completed_at || '', input.week_start || '', input.note || '', input.reminder || '', input.covered_tasks])
  const request = pendingCompletions.get(identity) ?? {
    key: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    confirmed: false, input,
  }
  pendingCompletions.set(identity, request)
  const send = () => api<TaskLog>('/completions', 'POST', {
    ...request.input, idempotency_key: request.key, confirm_early: request.confirmed,
  }, actor)

  try {
    if (confirmEarly) request.confirmed = true
    const saved = await send()
    pendingCompletions.delete(identity)
    return saved
  } catch (error) {
    if (error instanceof ApiError && error.status < 500 && error.status !== 408) pendingCompletions.delete(identity)
    throw error
  }
}

export function deleteTaskLog(id: string, actor = getApiUser()) {
  return api('/completions/' + encodeURIComponent(id), 'DELETE', undefined, actor)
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

export function useTaskLogPages(householdId: string, filters: TaskLogFilters) {
  const size = 50
  return useInfiniteQuery({
    queryKey: ['taskLogs', 'pages', householdId, filters],
    initialPageParam: '',
    queryFn: ({ pageParam }) => listTaskLogs({ ...filters, limit: String(size), before: pageParam }),
    getNextPageParam: (page) => page.length === size ? page[page.length - 1].id : undefined,
    enabled: Boolean(householdId),
  })
}

function useCompletionMutation<Input, Output>(mutationFn: (input: Input, actor?: string) => Promise<Output>) {
  const cache = useQueryClient()
  const actor = useContext(ApiUserContext)
  return useMutation({
    mutationFn: (input: Input) => mutationFn(input, actor),
    onSuccess: () => {
      for (const key of [taskLogsKeys.all, ['tasks', 'list'], ['recommendations'], ['scores'], ['statistics'], ['reminders']]) {
        void cache.invalidateQueries({ queryKey: key })
      }
    },
  })
}

export function useCreateTaskLog() {
  return useCompletionMutation(({ input, confirmed }: { input: TaskLogInput; confirmed?: boolean }, actor) =>
    createTaskLog(input, actor, confirmed))
}

export function useDeleteTaskLog() {
  return useCompletionMutation(deleteTaskLog)
}

export function useCorrectTaskLog() {
  return useCompletionMutation(({ id, input }: { id: string; input: TaskLogInput }, actor) =>
    api<TaskLog>('/completions/' + encodeURIComponent(id), 'PATCH', input, actor))
}

export function useHouseholdMembers(householdId: string) {
  return useQuery({
    queryKey: taskLogsKeys.members(householdId),
    queryFn: listHouseholdMembers,
    enabled: Boolean(householdId),
  })
}
