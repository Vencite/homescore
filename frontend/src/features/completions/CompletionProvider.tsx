import { useTranslation } from 'react-i18next'
import { useRef, useState, useEffect, type ReactNode } from 'react'
import { Dialog } from '../../components/ui/Dialog'
import { ApiError, errorMessage } from '../../lib/api'
import { useCreateTaskLog, useDeleteTaskLog, type TaskLogInput } from '../../lib/taskLogs'
import { CompletionContext } from '../../lib/useCompleteTask'
import { formatPoints } from '../../lib/weekScore'

export function CompletionProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const create = useCreateTaskLog()
  const remove = useDeleteTaskLog()
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ text: string; id?: string; error?: boolean } | null>(null)
  const [question, setQuestion] = useState<{ text: string; resolve: (value: boolean) => void } | null>(null)
  useEffect(() => {
    if (!notice || notice.error) return
    const timer = setTimeout(() => setNotice(null), 10000)
    return () => clearTimeout(timer)
  }, [notice])
  async function save(input: TaskLogInput) {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setNotice(null)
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
      setNotice({
        text: t('completion.logged', { name: saved.task_name_snapshot, points: formatPoints(saved.points_snapshot) }),
        id: saved.id,
      })
      return true
    } catch (error) {
      setNotice({ text: errorMessage(error, t('completion.saveFailed')), error: true })
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function undo() {
    if (!notice?.id || lock.current) return
    lock.current = true
    setBusy(true)
    try {
      await remove.mutateAsync(notice.id)
      setNotice({ text: t('completion.undone') })
    } catch (error) {
      setNotice({ ...notice, text: errorMessage(error, t('completion.undoFailed')), error: true })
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
    <CompletionContext.Provider value={{ save, busy, notice, undo, dismiss: () => setNotice(null) }}>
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
