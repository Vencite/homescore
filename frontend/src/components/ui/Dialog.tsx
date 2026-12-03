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
  compact = false,
  drawer = false,
  className,
  footer,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  pending?: boolean
  dirty?: boolean
  finishLabel?: string
  compact?: boolean
  drawer?: boolean
  className?: string
  footer?: (dismiss: () => void) => ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useRef<number | null>(null)
  const [discard, setDiscard] = useState(false)
  const id = useId()
  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const mobile = window.matchMedia('(max-width: 767px)')
    const inline = window.matchMedia('(min-width: 1024px)')
    const viewport = window.visualViewport
    const drawer = dialog.classList.contains('filter-drawer')
    function fitVisibleViewport() {
      if (!viewport || (!mobile.matches && !drawer)) return
      const height = Math.round(viewport.height) + 'px'
      const bottom = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)) + 'px'
      if (drawer) {
        dialog.style.height = inline.matches ? '' : height
        dialog.style.bottom = inline.matches ? '' : bottom
      } else {
        dialog.style.setProperty('--visible-height', height)
        dialog.style.setProperty('--visible-bottom', bottom)
      }
    }
    fitVisibleViewport()
    viewport?.addEventListener('resize', fitVisibleViewport)
    viewport?.addEventListener('scroll', fitVisibleViewport)
    function showDrawer() {
      if (drawer && inline.matches) dialog.show()
      else dialog.showModal()
    }
    function switchDrawer() {
      const focused = document.activeElement
      dialog.close()
      showDrawer()
      fitVisibleViewport()
      if (focused instanceof HTMLElement && dialog.contains(focused)) focused.focus({ preventScroll: true })
    }
    showDrawer()
    if (drawer) inline.addEventListener('change', switchDrawer)
    if (drawer || (dialog.classList.contains('compact-dialog') && mobile.matches)) {
      dialog.querySelector<HTMLButtonElement>('.sheet-header button')?.focus()
    } else dialog.querySelector<HTMLElement>('[data-initial-focus="true"]')?.focus()
    return () => {
      viewport?.removeEventListener('resize', fitVisibleViewport)
      viewport?.removeEventListener('scroll', fitVisibleViewport)
      inline.removeEventListener('change', switchDrawer)
      const restoreFocus = dialog.contains(document.activeElement)
      dialog.close()
      queueMicrotask(() => {
        if (restoreFocus && opener?.isConnected && document.activeElement === document.body) opener.focus({ preventScroll: true })
      })
    }
  }, [])
  function dismiss() {
    if (pending) return
    if (dirty) setDiscard(true)
    else onClose()
  }
  return (
    <dialog
      ref={ref}
      className={[drawer ? 'filter-drawer' : compact ? 'compact-dialog' : '', className].filter(Boolean).join(' ')}
      aria-labelledby={id}
      onKeyDown={event => {
        if (drawer && event.key === 'Escape' && !event.currentTarget.matches(':modal')) {
          event.preventDefault()
          dismiss()
        }
      }}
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
          if (!drawer && event.pointerType === 'touch' && !(event.target as Element).closest('button')) {
            drag.current = event.clientY
            event.currentTarget.setPointerCapture(event.pointerId)
          }
        }}
        onPointerMove={(event) => {
          if (drag.current !== null)
            ref.current?.style.setProperty('--drag-transform', 'translateY(' + Math.max(0, event.clientY - drag.current) + 'px)')
        }}
        onPointerCancel={() => {
          drag.current = null
          ref.current?.style.removeProperty('--drag-transform')
        }}
        onPointerUp={(event) => {
          if (drag.current !== null && event.clientY - drag.current > 72) dismiss()
          drag.current = null
          ref.current?.style.removeProperty('--drag-transform')
        }}
      >
        <h2 id={id}>{title}</h2>
        <button className="icon-button" disabled={pending} onClick={dismiss} aria-label={t('common.close')}>
          <X />
        </button>
      </header>
      {children}
      {footer && <footer className="dialog-footer">{footer(dismiss)}</footer>}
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
