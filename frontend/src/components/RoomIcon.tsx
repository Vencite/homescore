import { createElement } from 'react'

interface RoomIconProps {
  icon?: string | null
  label?: string | null
}

export function RoomIcon({ icon, label }: RoomIconProps) {
  const text = icon?.trim() || '⌂'

  return createElement(
    'span',
    {
      className: 'room-icon',
      'aria-label': label ? `Pomieszczenie: ${label}` : 'Pomieszczenie',
      title: label ?? undefined,
    },
    text,
  )
}
