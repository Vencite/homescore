import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Check, ChevronDown, ChevronUp, Info, TriangleAlert, X } from 'lucide-react'
import {
  addToast,
  emptyToasts,
  layoutToasts,
  noticeDuration,
  removeToast,
  runToastAction,
  ToastContext,
  type ToastInput,
  type ToastNotice,
  type ToastState,
} from '../../lib/toast'
import { animateEnter, reducedMotion } from './motion'

const icons = { success: Check, info: Info, warning: TriangleAlert, error: AlertCircle }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [host] = useState(() => {
    const node = document.createElement('div')
    node.className = 'toast-host'
    return node
  })
  const [state, setState] = useState<ToastState>(emptyToasts)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    const root = document.documentElement
    function measure() {
      if (host.parentElement === document.body) root.style.setProperty('--page-toast-height', host.offsetHeight + 'px')
    }
    function place() {
      const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog:modal')
      const target = dialogs[dialogs.length - 1] ?? document.body
      if (host.parentElement !== target) {
        target.append(host)
        measure()
      }
    }
    const observer = new MutationObserver(place)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
    const resize = new ResizeObserver(measure)
    place()
    resize.observe(host)
    return () => {
      observer.disconnect()
      resize.disconnect()
      root.style.removeProperty('--page-toast-height')
      host.remove()
    }
  }, [host])

  function notify(input: ToastInput) {
    setState((current) => addToast(current, input))
  }

  const exitToast = useRef<HTMLDivElement | null>(null)
  useEffect(() => () => exitToast.current?.remove(), [])

  function dismiss(id: number, node: HTMLDivElement | null) {
    if (node && !node.hidden && !reducedMotion() && !document.hidden && host.parentElement) {
      // Retire actions immediately while the last visible notice fades out.
      exitToast.current?.remove()
      const ghost = node.cloneNode(true) as HTMLDivElement
      const box = node.getBoundingClientRect()
      ghost.inert = true
      ghost.setAttribute('aria-hidden', 'true')
      ghost.classList.add('toast-exit')
      Object.assign(ghost.style, { top: box.top + 'px', left: box.left + 'px', width: box.width + 'px' })
      host.parentElement.append(ghost)
      exitToast.current = ghost
      const animation = ghost.getAnimations()[0]
      if (animation) void animation.finished.then(() => ghost.remove(), () => ghost.remove())
      else ghost.remove()
    }
    setState((current) => removeToast(current, id))
  }

  const collapsed = useMemo(() => layoutToasts(state.notices, false), [state.notices])
  const open = expanded && collapsed.hiddenActions > 0
  const layout = useMemo(() => layoutToasts(state.notices, open), [state.notices, open])
  const visible = new Set(layout.visible.map((notice) => notice.id))

  return (
    <ToastContext.Provider value={notify}>
      {children}
      {createPortal(
        <>
          {state.notices.map((notice) => (
            <Toast
              key={notice.id}
              notice={notice}
              hidden={!visible.has(notice.id)}
              dismiss={(node) => dismiss(notice.id, node)}
            />
          ))}
          {collapsed.hiddenActions > 0 && (
            <button
              type="button"
              className="toast-more"
              aria-expanded={open}
              onClick={() => setExpanded((value) => !value)}
            >
              {open ? <ChevronUp aria-hidden="true" size={16} /> : <ChevronDown aria-hidden="true" size={16} />}
              {open
                ? <MoreLabel keyName="feedback.hideActions" count={collapsed.hiddenActions} />
                : <MoreLabel keyName="feedback.moreActions" count={collapsed.hiddenActions} />}
            </button>
          )}
        </>,
        host,
      )}
    </ToastContext.Provider>
  )
}

function MoreLabel({ keyName, count }: { keyName: 'feedback.moreActions' | 'feedback.hideActions'; count: number }) {
  const { t } = useTranslation()
  return <span>{t(keyName, { count })}</span>
}

function Toast({ notice, hidden, dismiss }: { notice: ToastNotice; hidden: boolean; dismiss: (node: HTMLDivElement | null) => void }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const dismissRef = useRef(dismiss)
  const running = useRef(false)
  const refreshTimer = useRef<() => void>(() => {})
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const variant = failed ? 'error' : notice.variant ?? 'success'
  const Icon = icons[variant]

  useLayoutEffect(() => {
    const node = ref.current!
    if (!node.hidden) return animateEnter(node, '--motion-toast-in')
  }, [])
  useEffect(() => { dismissRef.current = dismiss }, [dismiss])
  useEffect(() => {
    const lifetime = noticeDuration({ ...notice, variant })
    if (lifetime === null) return
    const node = ref.current!
    let remaining = lifetime
    let started = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    function update() {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
        remaining -= performance.now() - started
      }
      if (document.hidden || node.matches(':hover, :focus-within') || running.current) return
      started = performance.now()
      timer = setTimeout(() => dismissRef.current(node), remaining)
    }
    refreshTimer.current = update
    const events = ['pointerenter', 'pointerleave', 'focusin', 'focusout']
    let active = true
    function scheduleUpdate() {
      queueMicrotask(() => { if (active) update() })
    }
    for (const event of events) node.addEventListener(event, scheduleUpdate)
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      clearTimeout(timer)
      refreshTimer.current = () => {}
      active = false
      for (const event of events) node.removeEventListener(event, scheduleUpdate)
      document.removeEventListener('visibilitychange', update)
    }
  }, [notice, variant])

  async function act() {
    if (!notice.action || running.current) return
    running.current = true
    refreshTimer.current()
    setPending(true)
    setFailed(false)
    const done = await runToastAction(notice.action.run)
    running.current = false
    setPending(false)
    setFailed(!done)
    if (done) dismiss(ref.current)
    else refreshTimer.current()
  }

  return (
    <div ref={ref} className={'toast toast-' + variant} hidden={hidden}>
      <Icon aria-hidden="true" size={18} />
      <span role={variant === 'error' ? 'alert' : 'status'}>{failed ? t('completion.undoFailed') : notice.text}</span>
      {notice.action && <button type="button" onClick={act} disabled={pending}>{notice.action.label}</button>}
      <button type="button" disabled={pending} aria-label={t('feedback.dismiss')} onClick={() => dismiss(ref.current)}>
        <X aria-hidden="true" size={16} />
      </button>
    </div>
  )
}
