import { createContext, useContext } from 'react'
import type { TaskLogInput } from './taskLogs'

export const CompletionContext = createContext<{
  save: (input: TaskLogInput) => Promise<boolean>
  busy: boolean
  notice: { text: string; id?: string; error?: boolean } | null
  undo: () => void
  dismiss: () => void
} | null>(null)

export function useCompleteTask() {
  const context = useContext(CompletionContext)
  if (!context) throw new Error('Missing completion provider')
  return context
}
