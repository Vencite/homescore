import { createContext, useContext } from 'react'

export type ToastInput = {
  operation?: string
  text: string
  variant?: 'success' | 'info' | 'warning' | 'error'
  action?: { label: string; run: () => Promise<boolean> }
}

export const ToastContext = createContext<((notice: ToastInput) => void) | null>(null)

export function useToast() {
  const notify = useContext(ToastContext)
  if (!notify) throw new Error('Missing toast provider')
  return notify
}

export const ToastUndoCapacity = createContext(true)

export function enqueueToast<T extends ToastInput>(items: T[], next: T): T[] {
  if (next.operation && items.some((item) => item.operation === next.operation)) return items
  // Actionable notices keep their slots. The remaining slot shows the latest feedback.
  return [...items.filter((item) => item.action), next]
}
