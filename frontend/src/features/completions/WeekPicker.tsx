import { useState } from 'react'
import { addDays, format, parseISO, startOfWeek } from 'date-fns'

function monday(day: string) {
  return format(startOfWeek(parseISO(day), { weekStartsOn: 1 }), 'yyyy-MM-dd')
}

function range(week: string) {
  const start = parseISO(week)
  return `${format(start, 'dd.MM.yyyy')} – ${format(addDays(start, 6), 'dd.MM.yyyy')}`
}

export function WeekPicker({ date, value, onChange }: {
  date?: string
  value: string
  onChange: (week: string) => void
}) {
  const [custom, setCustom] = useState(false)
  const base = date ? monday(date) : ''
  const adjacent = base ? [-7, 7].map((days) => format(addDays(parseISO(base), days), 'yyyy-MM-dd')) : []
  const weeks = [...new Set([...adjacent, ...(value && value !== base ? [value] : [])])].sort()
  return (
    <>
      <label className="field">Tydzień rozliczeniowy
        <select value={custom ? 'custom' : value === base ? '' : value} onChange={(event) => {
          const selected = event.target.value
          setCustom(selected === 'custom')
          if (selected !== 'custom') onChange(selected)
        }}>
          <option value="">{base ? `${range(base)} (według daty)` : 'Według daty wykonania'}</option>
          {weeks.map((week) => <option key={week} value={week}>{range(week)}</option>)}
          <option value="custom">Inny tydzień…</option>
        </select>
      </label>
      {custom && (
        <label className="field">Dowolny dzień wybranego tygodnia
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
