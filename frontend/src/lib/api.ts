import { i18n } from '../locales/language'
import { createContext } from 'react'

export const ApiUserContext = createContext<string | undefined>(undefined)

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public reason?: string) {
    super(message)
  }
}

let displayedUser: string | undefined

export function setApiUser(user: string | undefined) {
  displayedUser = user
}

export function getApiUser() {
  return displayedUser
}

export async function api<T>(path: string, method = 'GET', body?: object, actor = displayedUser): Promise<T> {
  const headers: Record<string, string> = {}
  if (actor) headers['X-HomeScore-User'] = actor
  const request: RequestInit = { method, headers }
  if (body instanceof FormData) {
    request.body = body
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    request.body = JSON.stringify(body)
  }
  const send = () => fetch('/api' + path, request)
  const response = await send().catch((error: unknown) => {
    if (method === 'POST' && path === '/completions' && actor && actor === displayedUser) return send()
    window.dispatchEvent(new Event('homescore-connection-lost'))
    throw error
  })
  const value = await response.json().catch(() => undefined)
  if (!response.ok) {
    if ([502, 503, 504].includes(response.status) && !['updater_unavailable', 'mail_unavailable', 'mail_key_unavailable'].includes(value?.code)) window.dispatchEvent(new Event('homescore-connection-lost'))
    if (actor === displayedUser && path !== '/login' && (response.status === 401 || response.status === 412)) {
      window.dispatchEvent(new Event('homescore-session'))
    }
    throw new ApiError(response.status, value?.message ?? i18n.t('errors.internal_error'), value?.code, value?.reason)
  }
  if (value === undefined) throw new Error(i18n.t('errors.invalid_response'))
  return value as T
}

export function errorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback
  const key = `errors.${error.reason ?? error.code}`
  if (i18n.language === 'pl' && !error.reason) return error.message
  return i18n.exists(key) ? i18n.t(key) : fallback
}
