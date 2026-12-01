import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import { api } from './api'
import type { TaskStatusInfo } from './taskStatus'

export type TaskType = 'quick' | 'normal' | 'big' | 'seasonal'

export type CadenceType = 'interval' | 'on_demand'

export type Room = {
  id: string
  name: string
  icon?: string
  sort_order: number
  is_active: boolean
}

export type TaskCategory = {
  id: string
  name: string
  builtin: boolean
  kind: 'cleaning' | 'cooking' | 'pets' | 'other'
  sort_order: number
  is_active: boolean
}

export type Task = {
  id: string
  room: string
  category: string
  name: string
  description?: string
  points: number
  task_type: TaskType
  cadence_type: CadenceType
  interval_days: number
  counts_toward_weekly_goal: boolean
  priority?: number
  is_active: boolean
  archived_at?: string
  created_by: string
  statusInfo: TaskStatusInfo
  expand?: {
    room?: Room
    category?: TaskCategory
  }
}

export type TaskInput = {
  room: string
  category: string
  name: string
  description?: string
  points: number
  task_type: TaskType
  cadence_type?: CadenceType
  interval_days?: number | null
  counts_toward_weekly_goal: boolean
  priority?: number
  is_active: boolean
}

export type RoomInput = {
  name: string
  icon?: string
  sort_order: number
  is_active: boolean
}

export type CategoryInput = {
  name: string
  kind: TaskCategory['kind']
  sort_order: number
  is_active: boolean
}

export const taskTypeLabels: Record<TaskType, string> = {
  quick: 'Szybkie',
  normal: 'Normalne',
  big: 'Duże',
  seasonal: 'Sezonowe',
}

export const cadenceLabels: Record<CadenceType, string> = {
  interval: 'Zadanie cykliczne',
  on_demand: 'Na żądanie',
}

export const cadenceShortLabels: Record<CadenceType, string> = {
  interval: 'cykliczne',
  on_demand: 'na żądanie',
}

export function describeCadence(task: {
  cadence_type?: CadenceType | null
  interval_days?: number | null
}): string {
  if (task.cadence_type === 'on_demand') return 'na żądanie'
  if (!task.interval_days || task.interval_days < 1) return 'brak interwału'
  return describeInterval(task.interval_days)
}

export const categoryKindLabels: Record<TaskCategory['kind'], string> = {
  cleaning: 'Sprzątanie',
  cooking: 'Gotowanie',
  pets: 'Zwierzęta',
  other: 'Inne',
}

export const intervalPresets: Array<{ label: string; value: number }> = [
  { label: 'Codziennie', value: 1 },
  { label: 'Co 2 dni', value: 2 },
  { label: 'Co 3 dni', value: 3 },
  { label: 'Co tydzień', value: 7 },
  { label: 'Co 2 tygodnie', value: 14 },
  { label: 'Co miesiąc', value: 30 },
  { label: 'Co kwartał', value: 90 },
  { label: 'Co pół roku', value: 180 },
  { label: 'Rocznie', value: 365 },
]

export function describeInterval(days: number): string {
  const match = intervalPresets.find((preset) => preset.value === days)
  if (match) return match.label
  if (days % 30 === 0) return `Co ${days / 30} mies.`
  if (days % 7 === 0) return `Co ${days / 7} tyg.`
  return `Co ${days} dni`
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
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'rooms-all', householdId] })
    },
  })
}

export function useCreateCategory(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CategoryInput) => createCategory(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tasksKeys.categories(householdId) })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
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
      void queryClient.invalidateQueries({ queryKey: tasksKeys.rooms(householdId) })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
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
      void queryClient.invalidateQueries({ queryKey: tasksKeys.categories(householdId) })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'list', householdId] })
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] })
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'categories-all', householdId] })
    },
  })
}
