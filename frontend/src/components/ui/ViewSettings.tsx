import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AnchoredPopover } from './AnchoredPopover'

export function ViewSettings({ children, reset }: { children: ReactNode; reset: () => void }) {
  const { t } = useTranslation()
  const label = t('catalog.view')
  return <AnchoredPopover label={label} trigger={label}>
    {() => <>{children}<button type="button" onClick={reset}>{t('catalog.resetView')}</button></>}
  </AnchoredPopover>
}
