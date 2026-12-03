import { MoreHorizontal } from 'lucide-react'
import type { ComponentProps } from 'react'
import { AnchoredPopover } from './AnchoredPopover'

export function OverflowMenu({ label, triggerId, children }: Pick<ComponentProps<typeof AnchoredPopover>, 'label' | 'triggerId' | 'children'>) {
  return <AnchoredPopover label={label} triggerId={triggerId} trigger={<MoreHorizontal aria-hidden="true" />} iconOnly>{children}</AnchoredPopover>
}
