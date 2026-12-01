import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from './api'
import { useCreateTaskLog, useDeleteTaskLog } from './taskLogs'
import type { Task } from './tasks'

export interface UseCompleteTaskResult {
  complete: (task: Task) => Promise<boolean>
  undo: (logId: string, taskName: string) => Promise<boolean>
  isPending: boolean
  pendingId: string | null
  undoPendingId: string | null
  successMsg: string
  errorMsg: string
  clear: () => void
}

export function useCompleteTask(): UseCompleteTaskResult {
  const saving = useRef(false)
  const createLog = useCreateTaskLog()
  const deleteLog = useDeleteTaskLog()
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [undoPendingId, setUndoPendingId] = useState<string | null>(null)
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
      if (saving.current) return false
      saving.current = true
      setPendingId(task.id)
      setErrorMsg('')
      try {
        await createLog.mutateAsync({ task: task.id })
        setSuccessMsg(`Odznaczono: ${task.name}`)
        return true
      } catch (error) {
        setErrorMsg(errorMessage(error, 'Nie udało się zapisać wykonania.'))
        return false
      } finally {
        saving.current = false
        setPendingId(null)
      }
    },
    [createLog],
  )

  const undo = useCallback(
    async (logId: string, taskName: string): Promise<boolean> => {
      setUndoPendingId(logId)
      setErrorMsg('')
      try {
        await deleteLog.mutateAsync(logId)
        setSuccessMsg(`Cofnięto: ${taskName}`)
        return true
      } catch (error) {
        setErrorMsg(errorMessage(error, 'Nie udało się cofnąć wykonania.'))
        return false
      } finally {
        setUndoPendingId(null)
      }
    },
    [deleteLog],
  )

  const clear = useCallback(() => {
    setSuccessMsg('')
    setErrorMsg('')
  }, [])

  return {
    complete,
    undo,
    isPending: createLog.isPending || deleteLog.isPending,
    pendingId,
    undoPendingId,
    successMsg,
    errorMsg,
    clear,
  }
}
