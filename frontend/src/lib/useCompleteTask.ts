import { useCallback, useEffect, useState } from 'react'
import { format } from 'date-fns'
import { useCreateTaskLog } from './taskLogs'
import type { Task } from './tasks'

export interface UseCompleteTaskResult {
  complete: (task: Task) => Promise<boolean>
  isPending: boolean
  pendingId: string | null
  successMsg: string
  errorMsg: string
  clear: () => void
}

export function useCompleteTask(householdId: string, userId: string): UseCompleteTaskResult {
  const createLog = useCreateTaskLog()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (!successMsg) return
    const t = window.setTimeout(() => setSuccessMsg(''), 3500)
    return () => window.clearTimeout(t)
  }, [successMsg])

  useEffect(() => {
    if (!errorMsg) return
    const t = window.setTimeout(() => setErrorMsg(''), 3500)
    return () => window.clearTimeout(t)
  }, [errorMsg])

  const complete = useCallback(
    async (task: Task): Promise<boolean> => {
      setPendingId(task.id)
      setErrorMsg('')
      try {
        await createLog.mutateAsync({
          household: householdId,
          task: task.id,
          user: userId,
          completed_at: `${format(new Date(), 'yyyy-MM-dd')}T00:00:00.000Z`,
          points_snapshot: task.points,
          task_name_snapshot: task.name,
        })
        setSuccessMsg(`Zapisano: ${task.name}`)
        return true
      } catch {
        setErrorMsg('Nie udało się zapisać wykonania. Spróbuj ponownie.')
        return false
      } finally {
        setPendingId(null)
      }
    },
    [createLog, householdId, userId],
  )

  const clear = useCallback(() => {
    setSuccessMsg('')
    setErrorMsg('')
  }, [])

  return {
    complete,
    isPending: createLog.isPending,
    pendingId,
    successMsg,
    errorMsg,
    clear,
  }
}
