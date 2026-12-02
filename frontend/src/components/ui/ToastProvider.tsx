import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Check, Info, TriangleAlert, X } from 'lucide-react'
import { enqueueToast, ToastContext, ToastUndoCapacity, type ToastInput } from '../../lib/toast'

type Notice = ToastInput & { id: number }
const icons = { success: Check, info: Info, warning: TriangleAlert, error: AlertCircle }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [host] = useState(() => {
    const node = document.createElement('div')
    node.className = 'toast-host'
    return node
  })
  const [queue, setQueue] = useState<Notice[]>([])
  const nextId = useRef(0)

  useEffect(() => {
    function place() {
      const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog:modal')
      const target = dialogs[dialogs.length - 1] ?? document.body
      if (host.parentElement !== target) target.append(host)
    }
    const observer = new MutationObserver(place)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
    place()
    return () => {
      observer.disconnect()
      host.remove()
    }
  }, [host])

  function notify(input: ToastInput) {
    const notice = { ...input, id: ++nextId.current }
    setQueue((items) => enqueueToast(items, notice))
  }

  return (
    <ToastContext.Provider value={notify}>
      <ToastUndoCapacity.Provider value={queue.filter((notice) => notice.action).length < 2}>{children}</ToastUndoCapacity.Provider>
      {createPortal(queue.map((notice) => (
        <Toast key={notice.id} notice={notice} dismiss={() => setQueue((items) => items.filter((item) => item.id !== notice.id))} />
      )), host)}
    </ToastContext.Provider>
  )
}

function Toast({ notice, dismiss }: { notice: Notice; dismiss: () => void }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const dismissRef = useRef(dismiss)
  const running = useRef(false)
  const refreshTimer = useRef<() => void>(() => {})
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const variant = failed ? 'error' : notice.variant ?? 'success'
  const Icon = icons[variant]

  useEffect(() => { dismissRef.current = dismiss }, [dismiss])
  useEffect(() => {
    if (variant === 'error') return
    const node = ref.current!
    let remaining = notice.action ? 10000 : 4500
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
      timer = setTimeout(() => dismissRef.current(), remaining)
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
    try {
      if (await notice.action.run()) dismiss()
      else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      running.current = false
      refreshTimer.current()
      setPending(false)
    }
  }

  return (
    <div ref={ref} className={'toast toast-' + variant}>
      <Icon aria-hidden="true" size={18} />
      <span role={variant === 'error' ? 'alert' : 'status'}>{failed ? t('completion.undoFailed') : notice.text}</span>
      {notice.action && <button type="button" onClick={act} disabled={pending}>{notice.action.label}</button>}
      <button type="button" disabled={pending} aria-label={t('feedback.dismiss')} onClick={dismiss}>
        <X aria-hidden="true" size={16} />
      </button>
    </div>
  )
}
