import { LayoutList } from 'lucide-react'
import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AnchoredPopover } from './AnchoredPopover'

export function ViewSettings({ children, reset, compact }: { children: ReactNode; reset: () => void; compact?: boolean }) {
  const { t } = useTranslation()
  const label = t('catalog.view')
  return <AnchoredPopover label={label} trigger={<><LayoutList aria-hidden="true" /><span className={compact ? 'view-label-compact' : undefined}>{label}</span></>}>
    {() => <>{children}<button type="button" onClick={reset}>{t('catalog.resetView')}</button></>}
  </AnchoredPopover>
}
