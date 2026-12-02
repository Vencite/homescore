import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { addDays, format, parseISO } from 'date-fns'

import { monday, range } from '../../lib/calendar'

export function WeekPicker({ date, value, onChange }: {
  date?: string
  value: string
  onChange: (week: string) => void
}) {
  const { t } = useTranslation()
  const [custom, setCustom] = useState(false)
  const base = date ? monday(date) : ''
  const adjacent = base ? [-7, 7].map((days) => format(addDays(parseISO(base), days), 'yyyy-MM-dd')) : []
  const weeks = [...new Set([...adjacent, ...(value && value !== base ? [value] : [])])].sort()
  return (
    <>
      <label className="field">{t('completion.accountingWeek')}
        <select value={custom ? 'custom' : value === base ? '' : value} onChange={(event) => {
          const selected = event.target.value
          setCustom(selected === 'custom')
          if (selected !== 'custom') onChange(selected)
        }}>
          <option value="">{base ? t('completion.namedDateWeek', { week: range(base) }) : t('completion.byCompletionDate')}</option>
          {weeks.map((week) => <option key={week} value={week}>{range(week)}</option>)}
          <option value="custom">{t('completion.anotherWeek')}</option>
        </select>
      </label>
      {custom && (
        <label className="field">{t('completion.dayInWeek')}
          <input type="date" required onChange={(event) => {
            if (event.target.value) {
              onChange(monday(event.target.value))
              setCustom(false)
            }
          }} />
        </label>
      )}
    </>
  )
}
