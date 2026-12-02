import { useTranslation } from 'react-i18next'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Dialog({
  title,
  children,
  onClose,
  pending = false,
  dirty = false,
  finishLabel,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  pending?: boolean
  dirty?: boolean
  finishLabel?: string
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useRef<number | null>(null)
  const [discard, setDiscard] = useState(false)
  const id = useId()
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-initial-focus="true"]')?.focus()
    return () => dialog.close()
  }, [])
  function dismiss() {
    if (pending) return
    if (dirty) setDiscard(true)
    else onClose()
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        dismiss()
      }}
      onClick={(event) => {
        if (event.target === ref.current) {
          const box = event.currentTarget.getBoundingClientRect()
          if (
            event.clientX < box.left ||
            event.clientX > box.right ||
            event.clientY < box.top ||
            event.clientY > box.bottom
          )
            dismiss()
        }
      }}
    >
      <header
        className="sheet-header"
        onPointerDown={(event) => {
          if (event.pointerType === 'touch' && !(event.target as Element).closest('button')) {
            drag.current = event.clientY
            event.currentTarget.setPointerCapture(event.pointerId)
          }
        }}
        onPointerMove={(event) => {
          if (drag.current !== null)
            ref.current?.style.setProperty('--drag', Math.max(0, event.clientY - drag.current) + 'px')
        }}
        onPointerCancel={() => {
          drag.current = null
          ref.current?.style.removeProperty('--drag')
        }}
        onPointerUp={(event) => {
          if (drag.current !== null && event.clientY - drag.current > 72) dismiss()
          drag.current = null
          ref.current?.style.removeProperty('--drag')
        }}
      >
        <h2 id={id}>{title}</h2>
        <button className="icon-button" disabled={pending} onClick={dismiss} aria-label={t('common.close')}>
          <X />
        </button>
      </header>
      {children}
      {finishLabel && (
        <footer className="dialog-footer">
          <button type="button" disabled={pending} onClick={dismiss}>
            {finishLabel}
          </button>
        </footer>
      )}
      {discard && (
        <Dialog title={t('dialog.discardTitle')} onClose={() => setDiscard(false)}>
          <div className="sheet-body">
            <p>{t('dialog.discardSummary')}</p>
            <div className="sheet-actions">
              <button onClick={() => setDiscard(false)}>{t('dialog.keepEditing')}</button>
              <button className="danger" onClick={onClose}>
                {t('dialog.discard')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </dialog>
  )
}
