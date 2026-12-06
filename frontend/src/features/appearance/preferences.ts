import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'
import { api } from '../../lib/api'
import type { SessionState } from '../../lib/homescore'
import manifest from './uiManifest.json'

export type LayoutName = 'mobile' | 'desktop'
export type LayoutPreference = { navigation: string[]; showLabels: boolean; quickActions: string[]; startRoute: string }
export type UIPreferences = { version: number; revision: number; mobile: LayoutPreference; desktop: LayoutPreference; dashboard: { widgets: string[] } }

export const defaultPreferences: UIPreferences = manifest.defaults
export const mobileBounds = { min: manifest.mobileMin, max: manifest.mobileMax }
const path = '/profile/ui-preferences'
const mobileQuery = '(max-width: 767px)'

function subscribeLayout(change: () => void) {
  const media = window.matchMedia(mobileQuery)
  media.addEventListener('change', change)
  return () => media.removeEventListener('change', change)
}
export function currentLayout(): LayoutName {
  return window.matchMedia(mobileQuery).matches ? 'mobile' : 'desktop'
}
export function useLayoutName() {
  return useSyncExternalStore(subscribeLayout, currentLayout, () => 'desktop' as const)
}
export function uiPreferenceKey(household?: string, actor?: string) {
  return ['ui-preferences', household, actor] as const
}
export function uiPreferenceQuery(household?: string, actor?: string) {
  return queryOptions({
    queryKey: uiPreferenceKey(household, actor),
    queryFn: () => api<UIPreferences>(path, 'GET', undefined, actor),
    enabled: Boolean(household && actor),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
}
function storageKey(household: string, actor: string) {
  return 'homescore:ui-preferences-changed:' + JSON.stringify([household, actor])
}
export function announcePreferences(household: string, actor: string, revision: number) {
  try { localStorage.setItem(storageKey(household, actor), String(revision)) } catch {
    // Window focus still refreshes settings when storage is disabled.
  }
}
export function updatePreferences(input: UIPreferences, actor: string) {
  return api<UIPreferences>(path, 'PUT', input, actor)
}

export function useUIPreferences(session: SessionState | null) {
  const cache = useQueryClient()
  const household = session?.household.id
  const actor = session?.user.id
  useEffect(() => {
    if (!household || !actor) return
    const key = storageKey(household, actor)
    const refresh = () => { void cache.invalidateQueries({ queryKey: uiPreferenceKey(household, actor) }) }
    const changed = (event: StorageEvent) => {
      if (event.key === key) refresh()
    }
    const visible = () => { if (!document.hidden) refresh() }
    window.addEventListener('storage', changed)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener('storage', changed)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [cache, household, actor])
  return useQuery(uiPreferenceQuery(household, actor))
}
