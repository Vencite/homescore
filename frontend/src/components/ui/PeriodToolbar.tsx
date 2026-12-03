import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export function PeriodToolbar({ range, previous, next, preset, actions }: {
  range: ReactNode
  previous: () => void
  next: () => void
  preset?: ReactNode
  actions?: ReactNode
}) {
  const { t } = useTranslation()
  return <div className="period-toolbar">
    <div className="period-range">
      <button type="button" className="icon-button" aria-label={t('period.previous')} onClick={previous}><ChevronLeft /></button>
      <strong aria-live="polite">{range}</strong>
      <button type="button" className="icon-button" aria-label={t('period.next')} onClick={next}><ChevronRight /></button>
    </div>
    {(preset || actions) && <div className="page-actions">{preset}{actions}</div>}
  </div>
}
