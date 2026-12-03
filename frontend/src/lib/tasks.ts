import { translate } from '../locales/language'
import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import { api } from './api'
import type { TaskStatusInfo } from './taskStatus'

export type ScheduleScope = 'shared' | 'personal'

export type CadenceType = 'interval' | 'on_demand'

export type Room = {
  id: string
  name: string
  icon?: string
  sort_order: number
  is_active: boolean
}

export type TaskCategory = {
  icon?: string
  id: string
  name: string
  builtin: boolean
  system_name?: boolean
  kind: 'cleaning' | 'cooking' | 'pets' | 'other'
  sort_order: number
  is_active: boolean
}

export type Task = {
  id: string
  room: string
  category: string
  name: string
  priority?: number
  description?: string
  points: number
  aliases?: string
  min_gap_days: number
  estimated_minutes: number
  needs_done: boolean
  cadence_type: CadenceType
  interval_days: number
  counts_toward_weekly_goal: boolean
  is_active: boolean
  archived_at?: string
  created_by: string
  scope?: ScheduleScope
  subject?: string
  active_months?: number[]
  covers?: { id: string; name: string }[]
  statusInfo: TaskStatusInfo
  expand?: {
    room?: Room | null
    category?: TaskCategory
  }
}

export type TaskInput = {
  scope?: ScheduleScope
  active_months?: number[]
  covers?: string[]
  confirm_scope_change?: boolean
  room: string
  category: string
  name: string
  priority?: number
  description?: string
  points: number
  aliases?: string
  min_gap_days?: number
  estimated_minutes?: number
  needs_done?: boolean
  cadence_type?: CadenceType
  interval_days?: number | null
  counts_toward_weekly_goal: boolean
  is_active: boolean
}

export type RoomInput = {
  name: string
  icon?: string
  sort_order: number
  is_active: boolean
}

export type CategoryInput = {
  icon?: string
  name: string
  kind: TaskCategory['kind']
  sort_order: number
  is_active: boolean
}

export const categoryKindLabels = {
  cleaning: 'category.cleaning',
  cooking: 'category.cooking',
  pets: 'category.pets',
  other: 'category.other',
} as const

export function categoryName(category: Pick<TaskCategory, 'name' | 'kind' | 'system_name'>): string {
  return category.system_name ? translate(categoryKindLabels[category.kind]) : category.name
}

export function listRooms() {
  return api<Room[]>('/rooms')
}

export function listCategories() {
  return api<TaskCategory[]>('/categories')
}

export function listTasks(includeArchived = false) {
  return api<Task[]>('/tasks?all=' + includeArchived)
}

export function createTask(input: TaskInput) {
  return api<Task>('/tasks', 'POST', input)
}

export function updateTask(taskId: string, patch: Partial<TaskInput>) {
  return api<Task>('/tasks/' + encodeURIComponent(taskId), 'PATCH', patch)
}

export function setTaskActive(taskId: string, active: boolean) {
  return updateTask(taskId, { is_active: active })
}

export function listRoomsAll() {
  return api<Room[]>('/rooms?all=true')
}

export function listCategoriesAll() {
  return api<TaskCategory[]>('/categories?all=true')
}

export function createRoom(input: RoomInput) {
  return api<Room>('/rooms', 'POST', input)
}

export function createCategory(input: CategoryInput) {
  return api<TaskCategory>('/categories', 'POST', input)
}

export function updateRoom(roomId: string, patch: Partial<RoomInput>) {
  return api<Room>('/rooms/' + encodeURIComponent(roomId), 'PATCH', patch)
}

export function updateCategory(categoryId: string, patch: Partial<CategoryInput>) {
  return api<TaskCategory>('/categories/' + encodeURIComponent(categoryId), 'PATCH', patch)
}

export const tasksKeys = {
  all: ['tasks'] as const,
  list: (householdId: string, includeArchived: boolean) =>
    ['tasks', 'list', householdId, includeArchived] as const,
  rooms: (householdId: string) => ['tasks', 'rooms', householdId] as const,
  categories: (householdId: string) => ['tasks', 'categories', householdId] as const,
}

export function useRooms(householdId: string) {
  return useQuery({
    queryKey: tasksKeys.rooms(householdId),
    queryFn: listRooms,
    enabled: Boolean(householdId),
  })
}

export function useCategories(householdId: string) {
  return useQuery({
    queryKey: tasksKeys.categories(householdId),
    queryFn: listCategories,
    enabled: Boolean(householdId),
  })
}

export function useTasks(
  householdId: string,
  includeArchived = false,
  options?: Omit<UseQueryOptions<Task[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: tasksKeys.list(householdId, includeArchived),
    queryFn: () => listTasks(includeArchived),
    enabled: Boolean(householdId),
    ...options,
  })
}

export function useCreateTask(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: TaskInput) => createTask(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['workload'] })
    },
  })
}

export function useUpdateTask(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, patch }: { taskId: string; patch: Partial<TaskInput> }) =>
      updateTask(taskId, patch),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['workload'] })
    },
  })
}

export function useToggleTaskActive(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, active }: { taskId: string; active: boolean }) =>
      setTaskActive(taskId, active),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['workload'] })
    },
  })
}

export function useCreateRoom(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: RoomInput) => createRoom(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tasksKeys.rooms(householdId) })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['workload'] })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'rooms-all', householdId] })
    },
  })
}

export function useCreateCategory(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CategoryInput) => createCategory(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'categories-all', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['scores'] })
      void queryClient.invalidateQueries({ queryKey: tasksKeys.categories(householdId) })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['workload'] })
    },
  })
}

export function useRoomsAll(householdId: string) {
  return useQuery({
    queryKey: ['tasks', 'rooms-all', householdId] as const,
    queryFn: () => listRoomsAll(),
    enabled: Boolean(householdId),
  })
}

export function useCategoriesAll(householdId: string) {
  return useQuery({
    queryKey: ['tasks', 'categories-all', householdId] as const,
    queryFn: () => listCategoriesAll(),
    enabled: Boolean(householdId),
  })
}

export function useUpdateRoom(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ roomId, patch }: { roomId: string; patch: Partial<RoomInput> }) =>
      updateRoom(roomId, patch),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['statistics'] })
      void queryClient.invalidateQueries({ queryKey: tasksKeys.rooms(householdId) })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['workload'] })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'rooms-all', householdId] })
    },
  })
}

export function useUpdateCategory(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ categoryId, patch }: { categoryId: string; patch: Partial<CategoryInput> }) =>
      updateCategory(categoryId, patch),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['statistics'] })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'categories-all', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['scores'] })
      void queryClient.invalidateQueries({ queryKey: tasksKeys.categories(householdId) })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['workload'] })
    },
  })
}
