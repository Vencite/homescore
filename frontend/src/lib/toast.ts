import { createContext, useContext } from 'react'

export type ToastInput = {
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
