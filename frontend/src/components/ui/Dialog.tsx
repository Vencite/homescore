import { useTranslation } from 'react-i18next'
import { useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { motionDuration, reducedMotion } from './motion'
import { listenForSheetSwipe } from './sheetGesture'

export function Dialog({
  title,
  children,
  onClose,
  pending = false,
  dirty = false,
  finishLabel,
  compact = false,
  drawer = false,
  swipe = true,
  fullScreen = false,
  focusField = false,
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
  swipe?: boolean
  fullScreen?: boolean
  focusField?: boolean
  className?: string
  footer?: (dismiss: () => void) => ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  const cancelExit = useRef<(() => void) | null>(null)
  const [discard, setDiscard] = useState(false)
  const id = useId()
  const dismissBySwipe = useEffectEvent(() => dismiss())
  useLayoutEffect(() => {
    const dialog = ref.current!
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const mobile = window.matchMedia('(max-width: 767px)')
    const inline = window.matchMedia('(min-width: 1024px)')
    const viewport = window.visualViewport
    const drawer = dialog.classList.contains('filter-drawer')
    const stopSwipe = listenForSheetSwipe(dialog, () => mobile.matches && dialog.hasAttribute('data-swipe'), () => dismissBySwipe())
    function fitVisibleViewport() {
      if (!viewport || (!mobile.matches && !drawer)) return
      const height = Math.round(viewport.height) + 'px'
      const bottom = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)) + 'px'
      dialog.style.setProperty('--visible-top', Math.round(viewport.offsetTop) + 'px')
      dialog.style.setProperty('--visible-height', height)
      dialog.style.setProperty('--visible-bottom', bottom)
    }
    fitVisibleViewport()
    viewport?.addEventListener('resize', fitVisibleViewport)
    viewport?.addEventListener('scroll', fitVisibleViewport)
    function showDrawer() {
      if (drawer && inline.matches) dialog.show()
      else dialog.showModal()
    }
    function switchDrawer() {
      if (dialog.hasAttribute('data-closing')) return
      const focused = document.activeElement
      dialog.close()
      showDrawer()
      fitVisibleViewport()
      if (focused instanceof HTMLElement && dialog.contains(focused)) focused.focus({ preventScroll: true })
    }
    showDrawer()
    if (drawer) inline.addEventListener('change', switchDrawer)
    if (drawer || (dialog.classList.contains('compact-dialog') && mobile.matches && !dialog.hasAttribute('data-focus-field'))) {
      dialog.querySelector<HTMLButtonElement>('.sheet-header button')?.focus()
    } else dialog.querySelector<HTMLElement>('[data-initial-focus="true"]')?.focus()
    return () => {
      stopSwipe()
      cancelExit.current?.()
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
  function close() {
    const dialog = ref.current
    if (!dialog?.open || dialog.hasAttribute('data-closing')) return
    if (!dialog.matches(':modal') || reducedMotion() || document.hidden) {
      onClose()
      return
    }
    dialog.dataset.closing = ''
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const timer = window.setTimeout(finish, motionDuration(getComputedStyle(dialog), '--motion-exit') + 50)
    function cleanup() {
      window.clearTimeout(timer)
      dialog?.removeEventListener('transitionend', ended)
      document.removeEventListener('visibilitychange', hidden)
      motion.removeEventListener('change', motionChanged)
      cancelExit.current = null
    }
    function finish() {
      cleanup()
      onClose()
    }
    function ended(event: TransitionEvent) {
      if (event.target === dialog && !event.pseudoElement && event.propertyName === 'opacity') finish()
    }
    function hidden() {
      if (document.hidden) finish()
    }
    function motionChanged() {
      if (motion.matches) finish()
    }
    cancelExit.current = cleanup
    dialog.addEventListener('transitionend', ended)
    document.addEventListener('visibilitychange', hidden)
    motion.addEventListener('change', motionChanged)
  }
  function dismiss() {
    if (pending || ref.current?.hasAttribute('data-closing')) return
    if (dirty) setDiscard(true)
    else close()
  }
  return (
    <dialog
      ref={ref}
      className={[drawer ? 'filter-drawer' : compact ? 'compact-dialog' : '', className].filter(Boolean).join(' ')}
      aria-labelledby={id}
      data-modal-draft={pending ? 'pending' : dirty ? 'dirty' : 'clean'}
      data-focus-field={focusField ? '' : undefined}
      data-swipe={swipe && !fullScreen ? '' : undefined}
      data-sheet-fullscreen={fullScreen ? '' : undefined}
      onClickCapture={event => {
        if (event.currentTarget.hasAttribute('data-closing')) {
          event.preventDefault()
          event.stopPropagation()
        }
      }}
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
      <header className="sheet-header">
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
        <Dialog title={t('dialog.discardTitle')} onClose={() => setDiscard(false)} swipe={false}>
          <div className="sheet-body">
            <p>{t('dialog.discardSummary')}</p>
            <div className="sheet-actions">
              <button data-initial-focus="true" onClick={() => setDiscard(false)}>{t('dialog.keepEditing')}</button>
              <button className="danger" onClick={() => { setDiscard(false); close() }}>
                {t('dialog.discard')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </dialog>
  )
}
