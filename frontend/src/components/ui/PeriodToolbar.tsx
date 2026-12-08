import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * The single period picker: a stepper (previous, live range, next), an optional
 * jump back to the current period, an optional search that fills the row, then presets
 * and page actions on the trailing edge.
 * Pass `picker` to let the range itself open a native picker (for example a month input).
 */
export function PeriodToolbar({ range, previous, next, current, preset, actions, picker, search }: {
  range: ReactNode
  previous: () => void
  next: () => void
  current?: { label: string; onClick: () => void }
  preset?: ReactNode
  actions?: ReactNode
  picker?: ReactNode
  /** A search field that shares the row and takes the remaining width. */
  search?: ReactNode
}) {
  const { t } = useTranslation()
  return <div className="period-toolbar">
    <div className="period-range">
      <button type="button" className="icon-button" aria-label={t('period.previous')} onClick={previous}><ChevronLeft /></button>
      <strong className={picker ? 'period-label has-picker' : 'period-label'} aria-live="polite">{range}{picker}</strong>
      <button type="button" className="icon-button" aria-label={t('period.next')} onClick={next}><ChevronRight /></button>
    </div>
    {current && <button type="button" className="period-current" onClick={current.onClick}>{current.label}</button>}
    {search && <div className="period-search">{search}</div>}
    {(preset || actions) && <div className="page-actions">{preset}{actions}</div>}
  </div>
}
