import type { ReactNode } from 'react'
import { X } from 'lucide-react'

interface ConfirmDialogProps {
  title: string
  eyebrow?: string
  children: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  pending?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  title,
  eyebrow = 'Potwierdzenie',
  children,
  confirmLabel = 'Potwierdź',
  cancelLabel = 'Anuluj',
  danger,
  pending,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={onCancel}>
      <div
        className="sheet-panel confirm-dialog"
        role="document"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet-header">
          <div>
            <p className="section-label">{eyebrow}</p>
            <h2>{title}</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Zamknij"
            onClick={onCancel}
          >
            <X aria-hidden="true" />
          </button>
        </header>
        <div className="sheet-body">
          {children}
          <div className="sheet-actions">
            <button
              className="text-button"
              type="button"
              onClick={onCancel}
              disabled={pending}
            >
              {cancelLabel}
            </button>
            <button
              className={`primary-button${danger ? ' danger' : ''}`}
              type="button"
              onClick={onConfirm}
              disabled={pending}
            >
              {pending ? 'Chwila…' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
