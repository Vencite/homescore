import { LayoutList } from 'lucide-react'
import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AnchoredPopover } from './AnchoredPopover'

export function ViewSettings({ children, reset, embedded }: { children: ReactNode; reset: () => void; embedded?: boolean }) {
  const { t } = useTranslation()
  const label = t('catalog.view')
  const controls = <>{children}<button type="button" onClick={reset}>{t('catalog.resetView')}</button></>
  if (embedded) return <details className="view-options"><summary>{label}</summary>{controls}</details>
  return <AnchoredPopover label={label} trigger={<><LayoutList aria-hidden="true" /><span>{label}</span></>}>
    {() => controls}
  </AnchoredPopover>
}
