import { useTranslation } from 'react-i18next'
import { lazy, Suspense, createElement, type ComponentType } from 'react'
import {
  Armchair,
  Baby,
  Bath,
  Bed,
  Box,
  Car,
  ChefHat,
  DoorClosed,
  DoorOpen,
  Fan,
  Flower,
  Home,
  Lamp,
  Laptop,
  Leaf,
  Microwave,
  Package,
  PawPrint,
  Refrigerator,
  ShowerHead,
  Sofa,
  Sprout,
  TreePalm,
  Trees,
  Tv,
  Umbrella,
  Utensils,
  WashingMachine,
  Warehouse,
  type LucideProps,
} from 'lucide-react'

// Persisted Lucide identifiers precede the MDI catalogue.
const legacyIcons: Record<string, ComponentType<LucideProps>> = {
  'sofa': Sofa,
  'armchair': Armchair,
  'bed': Bed,
  'door-open': DoorOpen,
  'door-closed': DoorClosed,
  'chef-hat': ChefHat,
  'refrigerator': Refrigerator,
  'washing-machine': WashingMachine,
  'microwave': Microwave,
  'utensils': Utensils,
  'bath': Bath,
  'shower-head': ShowerHead,
  'tv': Tv,
  'laptop': Laptop,
  'lamp': Lamp,
  'fan': Fan,
  'car': Car,
  'warehouse': Warehouse,
  'home': Home,
  'paw-print': PawPrint,
  'baby': Baby,
  'sprout': Sprout,
  'leaf': Leaf,
  'tree-palm': TreePalm,
  'trees': Trees,
  'flower': Flower,
  'box': Box,
  'package': Package,
  'umbrella': Umbrella,
}

const MdiIcon = lazy(() => import('./MdiIcon'))

interface RoomIconProps {
  icon?: string | null
  label?: string | null
  decorative?: boolean
}

export function RoomIcon({ icon, label, decorative }: RoomIconProps) {
  const { t } = useTranslation()
  const trimmed = icon?.trim() ?? ''
  const legacy = Object.hasOwn(legacyIcons, trimmed) ? legacyIcons[trimmed] : undefined
  const emoji = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Emoji_Modifier}|\u200d|\ufe0f|\u20e3)+$/u.test(trimmed)
  const mdi = /^mdi:[a-z0-9-]{1,60}$/.test(trimmed)
  const Icon = legacy ?? (!emoji && (trimmed || decorative) ? Box : undefined)
  const content = mdi ? <Suspense fallback={<Box size={18} aria-hidden="true" />}><MdiIcon name={trimmed.slice(4)} /></Suspense>
    : Icon ? createElement(Icon, { size: 18, 'aria-hidden': true }) : emoji ? trimmed : '⌂'

  return createElement(
    'span',
    {
      className: 'room-icon',
      'aria-hidden': decorative || undefined,
      'aria-label': decorative ? undefined : label ? t('common.namedRoom', { name: label }) : t('common.room'),
      title: decorative ? undefined : label ?? undefined,
    },
    content,
  )
}
