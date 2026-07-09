import { createElement } from 'react'
import type { AuthUser } from '../lib/homescore'
import { getDisplayAvatarUrl, getInitials, getUserDisplayName } from '../lib/userDisplay'

interface UserAvatarProps {
  user?: AuthUser | null
  fallbackLabel?: string
  size?: 'sm' | 'md'
}

export function UserAvatar({ user, fallbackLabel = 'Domownik', size = 'sm' }: UserAvatarProps) {
  const label = getUserDisplayName(user, fallbackLabel)
  const avatarUrl = getDisplayAvatarUrl(user)

  return createElement(
    'span',
    { className: `user-avatar user-avatar-${size}`, 'aria-label': label, title: label },
    avatarUrl
      ? createElement('img', { src: avatarUrl, alt: '' })
      : createElement('span', { 'aria-hidden': true }, getInitials(label)),
  )
}
