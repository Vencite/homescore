import { api } from './api'

const enabledKey = 'homescore:push'
const pendingCache = 'homescore-navigation'
const pendingKey = '/pending-notification'

export type PushState = 'unsupported' | 'install' | 'insecure' | 'denied' | 'off' | 'on'

export function decodeKey(value: string) {
  const text = atob(value.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(text, (character) => character.charCodeAt(0))
}

function installed() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
}

function appleMobile() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

function support(): PushState | undefined {
  if (!window.isSecureContext) return 'insecure'
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return
  return appleMobile() && !installed() ? 'install' : 'unsupported'
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration('/')
  return await registration?.pushManager.getSubscription() ?? null
}

export async function pushState(user: string): Promise<PushState> {
  const missing = support()
  if (missing) return missing
  if (Notification.permission === 'denied') return 'denied'
  return Notification.permission === 'granted' && localStorage.getItem(enabledKey) === user && await currentSubscription() ? 'on' : 'off'
}

function sameKey(subscription: PushSubscription, key: Uint8Array) {
  const used = subscription.options.applicationServerKey
  if (!used) return true
  const bytes = new Uint8Array(used)
  return bytes.length === key.length && bytes.every((value, index) => value === key[index])
}

async function register(user: string, confirm: boolean) {
  const registration = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  const { publicKey } = await api<{ publicKey: string }>('/push', 'GET', undefined, user)
  const key = decodeKey(publicKey)
  let subscription = await registration.pushManager.getSubscription()
  if (subscription && !sameKey(subscription, key)) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const { endpoint, keys } = subscription.toJSON()
  await api('/push/subscription', 'PUT', { endpoint, p256dh: keys?.p256dh, auth: keys?.auth, confirm }, user)
}

/** Call directly from a tap: browsers reject permission prompts without one. */
export async function enablePush(user: string): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  await register(user, true)
  localStorage.setItem(enabledKey, user)
  return 'on'
}

export async function disablePush(user: string) {
  const subscription = await currentSubscription()
  if (subscription) {
    await api('/push/unsubscribe', 'POST', { endpoint: subscription.endpoint }, user)
    await subscription.unsubscribe()
  }
  localStorage.removeItem(enabledKey)
}

/** Subscriptions end with the session, so renew an enabled device after sign-in. */
export async function renewPush(user: string) {
  if (!support() && Notification.permission === 'granted' && localStorage.getItem(enabledKey) === user) await register(user, false)
}

/** Reads the notification target once. Old targets are dropped. */
export async function takeNotificationPath() {
  if (!('caches' in window)) return
  const cache = await caches.open(pendingCache)
  const stored = await cache.match(pendingKey)
  if (!stored) return
  await cache.delete(pendingKey)
  const { path, at } = await stored.json() as { path: string; at: number }
  return Date.now() - at < 60_000 && path.startsWith('/') && !path.startsWith('//') ? path : undefined
}
