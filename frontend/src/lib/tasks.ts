import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query'
import type { RecordModel } from 'pocketbase'
import { pb } from './pocketbase'

export type TaskType = 'quick' | 'normal' | 'big' | 'seasonal'

export type CadenceType = 'interval' | 'on_demand'

export type Room = RecordModel & {
  household: string
  name: string
  icon?: string
  sort_order: number
  is_active: boolean
}

export type TaskCategory = RecordModel & {
  household: string
  name: string
  kind: 'cleaning' | 'cooking' | 'pets' | 'other'
  sort_order: number
  is_active: boolean
}

export type Task = RecordModel & {
  household: string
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
  expand?: {
    room?: Room
    category?: TaskCategory
  }
}

export type TaskInput = {
  household: string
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
  household: string
  name: string
  icon?: string
  sort_order: number
  is_active: boolean
}

export type CategoryInput = {
  household: string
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

export async function listRooms(householdId: string): Promise<Room[]> {
  return pb.collection('rooms').getFullList<Room>({
    filter: pb.filter('household = {:householdId} && is_active = true', { householdId }),
    sort: 'sort_order,name',
  })
}

export async function listCategories(householdId: string): Promise<TaskCategory[]> {
  return pb.collection('task_categories').getFullList<TaskCategory>({
    filter: pb.filter('(household = {:householdId} || household = "") && is_active = true', {
      householdId,
    }),
    sort: 'sort_order,name',
  })
}

export async function listTasks(householdId: string, includeArchived = false): Promise<Task[]> {
  const filter = includeArchived
    ? pb.filter('household = {:householdId}', { householdId })
    : pb.filter('household = {:householdId} && is_active = true', { householdId })
  const records = await pb.collection('tasks').getFullList<Task>({
    filter,
    expand: 'room,category',
    sort: '-is_active,name',
  })
  // Defensive: old rows without cadence_type default to 'interval'.
  return records.map((r) =>
    r.cadence_type ? r : { ...r, cadence_type: 'interval' as CadenceType },
  )
}

export async function createTask(input: TaskInput): Promise<Task> {
  return pb.collection('tasks').create<Task>(input)
}

export async function updateTask(taskId: string, patch: Partial<TaskInput>): Promise<Task> {
  return pb.collection('tasks').update<Task>(taskId, patch)
}

export async function setTaskActive(taskId: string, active: boolean): Promise<Task> {
  const update: { is_active: boolean; archived_at: string | null } = { is_active: active, archived_at: null }
  if (!active) {
    update.archived_at = new Date().toISOString()
  }
  return pb.collection('tasks').update<Task>(taskId, update)
}

export async function listRoomsAll(householdId: string): Promise<Room[]> {
  return pb.collection('rooms').getFullList<Room>({
    filter: pb.filter('household = {:householdId}', { householdId }),
    sort: '-is_active,sort_order,name',
  })
}

export async function listCategoriesAll(householdId: string): Promise<TaskCategory[]> {
  return pb.collection('task_categories').getFullList<TaskCategory>({
    filter: pb.filter('(household = {:householdId} || household = "")', { householdId }),
    sort: 'household,-is_active,sort_order,name',
  })
}

export async function createRoom(input: RoomInput): Promise<Room> {
  return pb.collection('rooms').create<Room>(input)
}

export async function createCategory(input: CategoryInput): Promise<TaskCategory> {
  return pb.collection('task_categories').create<TaskCategory>(input)
}

export async function updateRoom(roomId: string, patch: Partial<RoomInput>): Promise<Room> {
  return pb.collection('rooms').update<Room>(roomId, patch)
}

export async function updateCategory(
  categoryId: string,
  patch: Partial<CategoryInput>,
): Promise<TaskCategory> {
  return pb.collection('task_categories').update<TaskCategory>(categoryId, patch)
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
    queryFn: () => listRooms(householdId),
    enabled: Boolean(householdId),
  })
}

export function useCategories(householdId: string) {
  return useQuery({
    queryKey: tasksKeys.categories(householdId),
    queryFn: () => listCategories(householdId),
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
    queryFn: () => listTasks(householdId, includeArchived),
    enabled: Boolean(householdId),
    ...options,
  })
}

export function useCreateTask(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: TaskInput) => createTask(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tasksKeys.list(householdId, false) })
      void queryClient.invalidateQueries({ queryKey: tasksKeys.list(householdId, true) })
    },
  })
}

export function useUpdateTask(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, patch }: { taskId: string; patch: Partial<TaskInput> }) =>
      updateTask(taskId, patch),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tasksKeys.list(householdId, false) })
      void queryClient.invalidateQueries({ queryKey: tasksKeys.list(householdId, true) })
    },
  })
}

export function useToggleTaskActive(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, active }: { taskId: string; active: boolean }) =>
      setTaskActive(taskId, active),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tasksKeys.list(householdId, false) })
      void queryClient.invalidateQueries({ queryKey: tasksKeys.list(householdId, true) })
    },
  })
}

export function useCreateRoom(householdId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: RoomInput) => createRoom(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: tasksKeys.rooms(householdId) })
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
    },
  })
}

export function useRoomsAll(householdId: string) {
  return useQuery({
    queryKey: ['tasks', 'rooms-all', householdId] as const,
    queryFn: () => listRoomsAll(householdId),
    enabled: Boolean(householdId),
  })
}

export function useCategoriesAll(householdId: string) {
  return useQuery({
    queryKey: ['tasks', 'categories-all', householdId] as const,
    queryFn: () => listCategoriesAll(householdId),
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
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'categories-all', householdId] })
    },
  })
}
