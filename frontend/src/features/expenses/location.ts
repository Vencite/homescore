import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { getApiUser } from '../../lib/api'
import type { Identity } from './expenses'

export type ExpenseLocation = {
  place_label?: string
  latitude?: number
  longitude?: number
  accuracy_m?: number
  captured_at?: string
}
export type LocationStatus = 'idle' | 'pending' | 'denied' | 'unavailable' | 'timeout' | 'ready'
const autoBlocked = new Set<string>()
const volatilePreference = new Map<string, boolean>()
const storageKey = ({ household, actor }: Identity) => 'homescore:expense-location:' + JSON.stringify([household, actor])

export function locationEnabled(identity: Identity) {
  const key = storageKey(identity)
  if (volatilePreference.has(key)) return volatilePreference.get(key) === true
  try { return localStorage.getItem(key) === 'on' } catch { return false }
}

export function storeLocationPreference(identity: Identity, enabled: boolean) {
  const key = storageKey(identity)
  try {
    localStorage.setItem(key, enabled ? 'on' : 'off')
    volatilePreference.delete(key)
  } catch { volatilePreference.set(key, enabled) }
}

export function canLocate() {
  return window.isSecureContext && Boolean(navigator.geolocation?.getCurrentPosition)
}

function canAutoLocate() {
  // Apple WebKit can report granted even when a native prompt is still needed.
  return canLocate() && !/iPhone|iPad|iPod/.test(navigator.userAgent) &&
    !navigator.vendor.includes('Apple') && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function requestDevicePosition(): Promise<{ location: ExpenseLocation } | { error: LocationStatus }> {
  if (!canLocate()) return Promise.resolve({ error: 'unavailable' })
  return new Promise(resolve => {
    const timer = window.setTimeout(() => resolve({ error: 'timeout' }), 3200)
    function finish(result: { location: ExpenseLocation } | { error: LocationStatus }) {
      window.clearTimeout(timer)
      resolve(result)
    }
    try {
      navigator.geolocation.getCurrentPosition(position => {
        const { latitude, longitude, accuracy } = position.coords
        const captured = new Date(position.timestamp)
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(captured.getTime()) ||
          Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
          finish({ error: 'unavailable' })
          return
        }
        finish({ location: {
          latitude: Math.round(latitude * 10_000) / 10_000,
          longitude: Math.round(longitude * 10_000) / 10_000,
          ...(Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 10_000_000 ? { accuracy_m: Math.round(accuracy) } : {}),
          captured_at: captured.toISOString(),
        } })
      }, error => finish({ error: error.code === 1 ? 'denied' : error.code === 3 ? 'timeout' : 'unavailable' }),
      { enableHighAccuracy: false, maximumAge: 30_000, timeout: 3000 })
    } catch { finish({ error: 'unavailable' }) }
  })
}

export function useExpenseLocation(identity: Identity, initial: ExpenseLocation | null, autoEligible: boolean) {
  const [location, setLocation] = useState(initial)
  const [status, setStatus] = useState<LocationStatus>('idle')
  const generation = useRef({ revision: 0 })
  const autoCandidate = useRef(false)
  const autoInFlight = useRef(false)
  const key = storageKey(identity)

  async function capture(ticket: number, automatic: boolean) {
    if (ticket !== generation.current.revision || getApiUser() !== identity.actor || automatic && document.hidden) return
    autoInFlight.current = automatic
    if (!automatic) setStatus('pending')
    const result = await requestDevicePosition()
    if (ticket !== generation.current.revision || getApiUser() !== identity.actor) return
    autoInFlight.current = false
    if ('location' in result && (!automatic || !document.hidden && locationEnabled(identity))) {
      autoCandidate.current = automatic
      setLocation(current => ({ ...result.location, place_label: current?.place_label }))
      setStatus('ready')
    } else if ('error' in result) {
      if (result.error === 'denied') autoBlocked.add(key)
      if (!automatic) setStatus(result.error)
    }
  }

  const checkAutomatic = useEffectEvent(async (ticket: number) => {
    if (!autoEligible || !locationEnabled(identity) || !canAutoLocate() || document.hidden || autoBlocked.has(key)) return
    try {
      const permission = navigator.permissions && await navigator.permissions.query({ name: 'geolocation' })
      if (permission?.state === 'granted' && locationEnabled(identity)) await capture(ticket, true)
    } catch {
      // An unknown permission can only be retried by a direct user action.
    }
  })
  useEffect(() => {
    const request = generation.current
    void checkAutomatic(++request.revision)
    return () => { request.revision++ }
  }, [])

  function cancel() {
    generation.current.revision++
    autoInFlight.current = false
    setStatus('idle')
  }
  function changeContext() {
    // Invalidate a permission query or fix that belonged to the first self-paid draft.
    if (autoInFlight.current || !autoCandidate.current && status === 'idle') cancel()
    if (autoCandidate.current) {
      autoCandidate.current = false
      cancel()
      setLocation(current => current?.place_label ? { place_label: current.place_label } : null)
    } else if (status === 'pending') cancel()
  }
  function remove() {
    cancel()
    autoCandidate.current = false
    setLocation(null)
  }
  return {
    location, status,
    manual: () => { autoCandidate.current = false; void capture(++generation.current.revision, false) },
    place: (place_label: string) => setLocation(current => ({ ...current, place_label })),
    changeContext, remove, cancel,
  }
}
