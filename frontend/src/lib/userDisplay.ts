import { translate } from '../locales/language'
import type { AuthUser } from './homescore'
import { getUserAvatarUrl } from './homescore'

export const MEMBER_COLORS = ['#0a0a0a', '#ff4d8b', '#1a3a3a', '#b8a4ed', '#ffb084', '#e8b94a'] as const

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

export function getDisplayAvatarUrl(user?: AuthUser | null): string | null {
  return getUserAvatarUrl(user)
}
