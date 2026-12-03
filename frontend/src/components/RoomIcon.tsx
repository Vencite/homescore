import { useTranslation } from 'react-i18next'
import { createElement, type ComponentType, type ReactNode } from 'react'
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

export type RoomIconOption = {
  value: string
  label: ReactNode
  Icon?: ComponentType<LucideProps>
}

// ponytail: single registry shared by picker + renderer; emoji values stay
// backward-compatible with existing rooms, lucide names render as components.
export const ROOM_ICONS: RoomIconOption[] = [
  { value: '', label: null },
  { value: '🧺', label: '🧺' },
  { value: '🛁', label: '🛁' },
  { value: '🍳', label: '🍳' },
  { value: '🛋️', label: '🛋️' },
  { value: '🛏️', label: '🛏️' },
  { value: '🚪', label: '🚪' },
  { value: '🧹', label: '🧹' },
  { value: '🌿', label: '🌿' },
  { value: '🐾', label: '🐾' },
  { value: '📦', label: '📦' },
  { value: 'sofa', label: <Sofa size={22} aria-hidden="true" />, Icon: Sofa },
  { value: 'armchair', label: <Armchair size={22} aria-hidden="true" />, Icon: Armchair },
  { value: 'bed', label: <Bed size={22} aria-hidden="true" />, Icon: Bed },
  { value: 'door-open', label: <DoorOpen size={22} aria-hidden="true" />, Icon: DoorOpen },
  { value: 'door-closed', label: <DoorClosed size={22} aria-hidden="true" />, Icon: DoorClosed },
  { value: 'chef-hat', label: <ChefHat size={22} aria-hidden="true" />, Icon: ChefHat },
  { value: 'refrigerator', label: <Refrigerator size={22} aria-hidden="true" />, Icon: Refrigerator },
  { value: 'washing-machine', label: <WashingMachine size={22} aria-hidden="true" />, Icon: WashingMachine },
  { value: 'microwave', label: <Microwave size={22} aria-hidden="true" />, Icon: Microwave },
  { value: 'utensils', label: <Utensils size={22} aria-hidden="true" />, Icon: Utensils },
  { value: 'bath', label: <Bath size={22} aria-hidden="true" />, Icon: Bath },
  { value: 'shower-head', label: <ShowerHead size={22} aria-hidden="true" />, Icon: ShowerHead },
  { value: 'tv', label: <Tv size={22} aria-hidden="true" />, Icon: Tv },
  { value: 'laptop', label: <Laptop size={22} aria-hidden="true" />, Icon: Laptop },
  { value: 'lamp', label: <Lamp size={22} aria-hidden="true" />, Icon: Lamp },
  { value: 'fan', label: <Fan size={22} aria-hidden="true" />, Icon: Fan },
  { value: 'car', label: <Car size={22} aria-hidden="true" />, Icon: Car },
  { value: 'warehouse', label: <Warehouse size={22} aria-hidden="true" />, Icon: Warehouse },
  { value: 'home', label: <Home size={22} aria-hidden="true" />, Icon: Home },
  { value: 'paw-print', label: <PawPrint size={22} aria-hidden="true" />, Icon: PawPrint },
  { value: 'baby', label: <Baby size={22} aria-hidden="true" />, Icon: Baby },
  { value: 'sprout', label: <Sprout size={22} aria-hidden="true" />, Icon: Sprout },
  { value: 'leaf', label: <Leaf size={22} aria-hidden="true" />, Icon: Leaf },
  { value: 'tree-palm', label: <TreePalm size={22} aria-hidden="true" />, Icon: TreePalm },
  { value: 'trees', label: <Trees size={22} aria-hidden="true" />, Icon: Trees },
  { value: 'flower', label: <Flower size={22} aria-hidden="true" />, Icon: Flower },
  { value: 'box', label: <Box size={22} aria-hidden="true" />, Icon: Box },
  { value: 'package', label: <Package size={22} aria-hidden="true" />, Icon: Package },
  { value: 'umbrella', label: <Umbrella size={22} aria-hidden="true" />, Icon: Umbrella },
]

interface RoomIconProps {
  icon?: string | null
  label?: string | null
  decorative?: boolean
}

export function RoomIcon({ icon, label, decorative }: RoomIconProps) {
  const { t } = useTranslation()
  const trimmed = icon?.trim() ?? ''
  const entry = trimmed ? ROOM_ICONS.find((option) => option.value === trimmed) : undefined
  const Icon = entry?.Icon ?? (decorative && !entry?.label ? Box : undefined)
  const text = trimmed || '⌂'

  return createElement(
    'span',
    {
      className: 'room-icon',
      'aria-hidden': decorative || undefined,
      'aria-label': decorative ? undefined : label ? t('common.namedRoom', { name: label }) : t('common.room'),
      title: decorative ? undefined : label ?? undefined,
    },
    Icon ? createElement(Icon, { size: 18, 'aria-hidden': true }) : text,
  )
}
