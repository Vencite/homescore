import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { api } from './api'

export type Reminder = {
  id: string
  sender: string
  recipient: string
  senderName: string
  recipientName: string
  kind: 'text' | 'catalogue'
  text: string
  task: string | null
  taskAvailable: boolean
  cancellationReason?: string
  note: string
  due: string
  status: 'pending' | 'done' | 'dismissed' | 'cancelled'
  created: string
  updated: string
  resolved: string | null
  completion: string | null
}

type Page = { items: Reminder[]; pending: number; more: boolean }
function list(direction: string, status: string, offset = 0) {
  return api<Page>('/reminders?' + new URLSearchParams({ direction, status, offset: String(offset) }))
}

export function useReminderPages(actor: string, direction: 'received' | 'sent', status: 'pending' | 'history') {
  return useInfiniteQuery({
    queryKey: ['reminders', actor, direction, status],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => list(direction, status, pageParam),
    getNextPageParam: (last, _, offset) => last.more ? offset + last.items.length : undefined,
    refetchInterval: 30000,
  })
}

export function useReminder(actor: string, id?: string) {
  return useQuery({
    queryKey: ['reminders', actor, id],
    queryFn: () => api<Reminder>('/reminders/' + encodeURIComponent(id!)),
    enabled: Boolean(id),
    refetchInterval: 30000,
  })
}
