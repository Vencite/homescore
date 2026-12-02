import { createContext, useContext } from 'react'

export type ToastInput = {
  operation?: string
  text: string
  variant?: 'success' | 'info' | 'warning' | 'error'
  action?: { label: string; run: () => Promise<boolean> }
}

export type ToastNotice = ToastInput & { id: number }
export type ToastState = { nextId: number; notices: ToastNotice[] }

export const ToastContext = createContext<((notice: ToastInput) => void) | null>(null)

export function useToast() {
  const notify = useContext(ToastContext)
  if (!notify) throw new Error('Missing toast provider')
  return notify
}

/** Rows on screen, including the compact control that reveals hidden undo actions. */
export const MAX_VISIBLE = 3
/** Plain messages are replaced oldest first. Undo actions end only by expiry or undo. */
export const MESSAGE_LIMIT = 3
const ACTION_LIFETIME = 10_000
const MESSAGE_LIFETIME = 4_500

export const emptyToasts: ToastState = { nextId: 0, notices: [] }

export function addToast(state: ToastState, input: ToastInput): ToastState {
  if (input.operation && state.notices.some((notice) => notice.operation === input.operation)) return state
  const notice = { ...input, id: state.nextId + 1 }
  if (notice.action) return { nextId: notice.id, notices: [...state.notices, notice] }
  const messages = state.notices.filter((item) => !item.action)
  const keep = new Set(messages.slice(1 - MESSAGE_LIMIT).map((item) => item.id))
  return {
    nextId: notice.id,
    notices: [...state.notices.filter((item) => item.action || keep.has(item.id)), notice],
  }
}

export function removeToast(state: ToastState, id: number): ToastState {
  const notices = state.notices.filter((notice) => notice.id !== id)
  return notices.length === state.notices.length ? state : { ...state, notices }
}

export type ToastLayout = { visible: ToastNotice[]; hiddenActions: number }

export function layoutToasts(notices: ToastNotice[], expanded: boolean): ToastLayout {
  const actions = notices.filter((notice) => notice.action)
  const messages = notices.filter((notice) => !notice.action)
  if (expanded) return { visible: [...actions, ...messages.slice(-1)], hiddenActions: 0 }
  // A newer message outranks an older undo action when space is short.
  const shownActions = actions.length > 2 ? actions.slice(messages.length ? -1 : -2) : actions
  const hiddenActions = actions.length - shownActions.length
  const messageSlots = MAX_VISIBLE - shownActions.length - (hiddenActions ? 1 : 0)
  return {
    visible: [...shownActions, ...messages.slice(-Math.max(0, messageSlots))],
    hiddenActions,
  }
}

export function noticeDuration(notice: ToastInput) {
  if (notice.action) return ACTION_LIFETIME
  return notice.variant === 'error' ? null : MESSAGE_LIFETIME
}

export async function runToastAction(run: () => Promise<boolean>) {
  try {
    return await run()
  } catch {
    return false
  }
}
