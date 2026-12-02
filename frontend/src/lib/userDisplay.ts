import { translate } from '../locales/language'
import type { AuthUser } from './homescore'
import { getUserAvatarUrl } from './homescore'

export const MEMBER_COLORS = ['#6550a5', '#9d4b28', '#16746e', '#285b9d', '#a33266', '#67531b'] as const

export function getUserDisplayName(
  user?: Pick<AuthUser, 'name' | 'email'> | null,
  fallback = translate('common.member'),
): string {
  return user?.name?.trim() || user?.email || fallback
}

export function getInitials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean)
  return (parts[0]?.[0] ?? 'D') + (parts[1]?.[0] ?? '')
}

export function getMemberColor(index: number): string {
  return MEMBER_COLORS[index % MEMBER_COLORS.length]
}

export function memberColorIndex(id: string) {
  return [...id].reduce((hash, character) => (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0, 0)
}

export function getDisplayAvatarUrl(user?: AuthUser | null): string | null {
  return getUserAvatarUrl(user)
}
