import { useTranslation } from 'react-i18next'
import { Check, X } from 'lucide-react'
import { useCompleteTask } from '../../lib/useCompleteTask'
export function Feedback() {
  const { t } = useTranslation()
  const { notice, undo, busy, dismiss } = useCompleteTask()
  if (!notice) return null
  return (
    <div className={'toast' + (notice.error ? ' error' : '')} role={notice.error ? 'alert' : 'status'}>
      {!notice.error && <Check size={18} />}
      <span>{notice.text}</span>
      {notice.id && (
        <button onClick={undo} disabled={busy}>
          {t('common.undo')}
        </button>
      )}
      <button aria-label={t('feedback.dismiss')} onClick={dismiss}>
        <X size={16} />
      </button>
    </div>
  )
}
