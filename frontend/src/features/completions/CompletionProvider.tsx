import { useTranslation } from 'react-i18next'
import { useContext, useRef, useState, type ReactNode } from 'react'
import { Dialog } from '../../components/ui/Dialog'
import { ApiError, errorMessage, getApiUser } from '../../lib/api'
import { useCreateTaskLog, useDeleteTaskLog, type TaskLogInput } from '../../lib/taskLogs'
import { CompletionContext } from '../../lib/useCompleteTask'
import { ToastUndoCapacity, useToast } from '../../lib/toast'
import { formatPoints } from '../../lib/weekScore'

export function CompletionProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const notify = useToast()
  const canKeepUndo = useContext(ToastUndoCapacity)
  const create = useCreateTaskLog()
  const remove = useDeleteTaskLog()
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [question, setQuestion] = useState<{ text: string; resolve: (value: boolean) => void } | null>(null)
  async function save(input: TaskLogInput) {
    if (lock.current) return false
    if (!canKeepUndo) {
      notify({ text: t('completion.undoCapacity'), variant: 'info' })
      return false
    }
    lock.current = true
    setBusy(true)
    const actor = getApiUser()
    try {
      let saved
      try {
        saved = await create.mutateAsync({ input })
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 422) throw error
        const confirmed = await new Promise<boolean>((resolve) =>
          setQuestion({ text: errorMessage(error, t('errors.early_confirmation_required')), resolve }),
        )
        if (!confirmed) return false
        saved = await create.mutateAsync({ input, confirmed })
      }
      notify({
        operation: 'completion:' + saved.id,
        text: t('completion.logged', { name: saved.task_name_snapshot, points: formatPoints(saved.points_snapshot) }),
        action: {
          label: t('common.undo'),
          run: async () => {
            if (getApiUser() !== actor) return true
            await remove.mutateAsync(saved.id)
            notify({ text: t('completion.undone') })
            return true
          },
        },
      })
      return true
    } catch (error) {
      const key = error instanceof ApiError && error.reason?.startsWith('reminder_') ? 'errors.' + error.reason : 'completion.saveFailed'
      notify({ text: t(key), variant: 'error' })
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function answer(value: boolean) {
    question?.resolve(value)
    setQuestion(null)
  }
  return (
    <CompletionContext.Provider value={{ save, busy }}>
      {children}
      {question && (
        <Dialog title={t('completion.confirmDuplicate')} onClose={() => answer(false)}>
          <div className="sheet-body">
            <p>{question.text}</p>
            <div className="sheet-actions">
              <button onClick={() => answer(false)}>{t('common.cancel')}</button>
              <button className="primary-button" onClick={() => answer(true)}>
                {t('completion.saveAnyway')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </CompletionContext.Provider>
  )
}
