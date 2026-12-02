import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog } from './Dialog'

export function FilterDrawer<T>({
  title, value, defaults, applyLabel, onApply, onClose, children, validate,
}: {
  title: string
  value: T
  defaults: T
  applyLabel: string
  validate?: (draft: T) => string | undefined
  onApply: (draft: T) => void
  onClose: () => void
  children: (draft: T, update: (patch: Partial<T>) => void) => ReactNode
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(value)
  const [submitted, setSubmitted] = useState(false)
  const error = submitted ? validate?.(draft) : undefined
  return (
    <Dialog title={title} onClose={onClose} drawer>
      <form className="drawer-form" onSubmit={(event) => {
        event.preventDefault()
        setSubmitted(true)
        if (validate?.(draft)) return
        onApply(draft)
        onClose()
      }}>
        <div className="sheet-body">
          {children(draft, (patch) => setDraft((current) => ({ ...current, ...patch })))}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
        <footer className="dialog-footer">
          <button type="button" onClick={() => { setDraft(defaults); setSubmitted(false) }}>{t('common.clear')}</button>
          <button className="primary-button">{applyLabel}</button>
        </footer>
      </form>
    </Dialog>
  )
}
