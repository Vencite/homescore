import { lazy, Suspense, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { addDays, differenceInCalendarDays, format, parseISO, startOfMonth } from 'date-fns'
import { Activity, CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, ListChecks, SlidersHorizontal, Star, Tag, Users } from 'lucide-react'
import { FilterDrawer } from '../components/ui/FilterDrawer'
import { QueryState } from '../components/ui/JournalRows'
import { api } from '../lib/api'
import { displayDate, monday } from '../lib/calendar'
import { useHouseholdMembers } from '../lib/taskLogs'
import { useHistoryFilters } from '../lib/historyFilters'
import { getMemberColor, memberColorIndex } from '../lib/userDisplay'
import { formattingLocale } from '../locales/language'
import { formatPoints, useScores } from '../lib/weekScore'

const StatisticsChart = lazy(() => import('../components/charts/StatisticsChart'))
const emptyFilters = { user: '', category: '', room: '', excludeCategory: '' }
const presets = ['week', '7', '30', '90', 'month', 'custom'] as const
type Period = { dateFrom: string; dateTo: string }
type Row = { kind: 'member' | 'category' | 'task'; id: string; label: string; day: string; count: number; points: number }
type Metric = 'points' | 'count'
type Bucket = 'day' | 'week' | 'month'
const shift = (date: string, days: number) => format(addDays(parseISO(date), days), 'yyyy-MM-dd')

function periodFor(preset: string, today: string): Period {
  return {
    dateTo: today,
    dateFrom: preset === 'week' ? monday(today)
      : preset === 'month' ? format(startOfMonth(parseISO(today)), 'yyyy-MM-dd')
      : shift(today, 1 - Number(preset)),
  }
}

function useStatistics(householdId: string, period: Period, filters: typeof emptyFilters, rank: Metric, enabled = true) {
  return useQuery({
    queryKey: ['statistics', householdId, period, filters, rank],
    queryFn: () => api<Row[]>('/statistics?' + new URLSearchParams({ ...period, ...filters, rank })),
    enabled,
  })
}

export function StatisticsView({ householdId }: { householdId: string }) {
  const scores = useScores()
  if (!scores.data) return <QueryState failed={scores.isError} retry={scores.refetch} />
  return <Statistics householdId={householdId} today={scores.data.today} />
}

function Statistics({ householdId, today }: { householdId: string; today: string }) {
  const { t } = useTranslation()
  const [custom, setCustom] = useState<Period | null>(() => {
    const query = new URLSearchParams(window.location.search)
    const dateFrom = query.get('dateFrom')
    const dateTo = query.get('dateTo')
    return dateFrom && dateTo && validRange({ dateFrom, dateTo }) ? { dateFrom, dateTo } : null
  })
  const [preset, setPreset] = useState(custom ? 'custom' : '30')
  const [filters, setFilters] = useState(emptyFilters)
  const [open, setOpen] = useState(false)
  const [compare, setCompare] = useState(false)
  const [metric, setMetric] = useState<Metric>('points')
  const [bucket, setBucket] = useState<Bucket>()
  const period = custom ?? periodFor(preset === 'custom' ? '30' : preset, today)
  const days = differenceInCalendarDays(parseISO(period.dateTo), parseISO(period.dateFrom)) + 1
  const comparison = { dateFrom: shift(period.dateFrom, -days), dateTo: shift(period.dateFrom, -1) }
  const query = useStatistics(householdId, period, filters, metric)
  const previous = useStatistics(householdId, comparison, filters, metric, compare && validRange(comparison))
  const members = useHouseholdMembers(householdId)
  const options = useHistoryFilters(householdId, open)
  const rows = query.data ?? []
  const daily = rows.filter((row) => row.kind === 'member')
  const prior = (previous.data ?? []).filter((row) => row.kind === 'member')
  const total = (list: Row[], key: Metric) => list.reduce((sum, row) => sum + row[key], 0)
  const included = new Map((members.data ?? []).filter(({ active, user }) => active && (!filters.user || user === filters.user))
    .map(({ user, expand }) => [user, expand?.user?.name || t('common.member')]))
  for (const row of daily) if (!included.has(row.id)) included.set(row.id, row.label)
  const labels = [...included].sort(([a], [b]) => a.localeCompare(b))
  const selectedBucket = bucket ?? (days <= 31 ? 'day' : days <= 120 ? 'week' : 'month')
  const buckets = new Map<string, Record<string, number | string>>()
  const activity = new Map<string, number>()
  const weekDays = Array<number>(7).fill(0)
  for (let offset = 0; offset < days; offset++) {
    const day = shift(period.dateFrom, offset)
    if (day > today) break
    const key = selectedBucket === 'day' ? day : selectedBucket === 'week' ? monday(day) : day.slice(0, 7) + '-01'
    if (!buckets.has(key)) buckets.set(key, { date: key, ...Object.fromEntries(labels.map(([id]) => ['member:' + id, 0])) })
  }
  for (const row of daily) {
    activity.set(row.day, (activity.get(row.day) ?? 0) + row.count)
    weekDays[(parseISO(row.day).getDay() + 6) % 7] += row.count
    const key = selectedBucket === 'day' ? row.day : selectedBucket === 'week' ? monday(row.day) : row.day.slice(0, 7) + '-01'
    const values = buckets.get(key)!
    values['member:' + row.id] = Number(values['member:' + row.id]) + row[metric]
  }
  const mostActive = [...activity].sort(([dayA, a], [dayB, b]) => b - a || dayA.localeCompare(dayB))[0]?.[0]
  function move(direction: number) {
    const moved = { dateFrom: shift(period.dateFrom, days * direction), dateTo: shift(period.dateTo, days * direction) }
    if (validRange(moved)) {
      setPreset('custom')
      setCustom(moved)
    }
  }
  const rankedRows = (kind: Row['kind']) => rows.filter((row) => row.kind === kind)
    .sort((a, b) => b[metric] - a[metric] || a.id.localeCompare(b.id))
  const peakWeekDay = Math.max(1, ...weekDays)
  const longWeekday = new Intl.DateTimeFormat(formattingLocale(), { weekday: 'long' })
  const shortWeekday = new Intl.DateTimeFormat(formattingLocale(), { weekday: 'short' })
  const metricTotal = total(daily, metric)
  const filterCount = Object.values(filters).filter(Boolean).length

  return (
    <div className="stack statistics-view">
      <section className="card statistics-toolbar">
        <div className="toolbar">
          <div className="statistics-date">
            <button type="button" className="icon-button" onClick={() => move(-1)} aria-label={t('weekly.previous')}><ChevronLeft aria-hidden="true" /></button>
            <strong>{displayDate(period.dateFrom)} – {displayDate(period.dateTo)}</strong>
            <button type="button" className="icon-button" onClick={() => move(1)} aria-label={t('weekly.next')}><ChevronRight aria-hidden="true" /></button>
          </div>
          <div className="toolbar statistics-controls">
            <select aria-label={t('statistics.periodLabel')} value={preset} onChange={(event) => {
              const id = event.target.value
              if (id === 'custom') return setOpen(true)
              setPreset(id)
              setCustom(null)
            }}>
              {presets.map(id => <option key={id} value={id}>{t('statistics.period.' + id)}</option>)}
            </select>
            <button type="button" onClick={() => setOpen(true)}><SlidersHorizontal aria-hidden="true" />{t('common.filters')}{filterCount ? ' (' + filterCount + ')' : ''}</button>
            <label><input type="checkbox" checked={compare} onChange={(event) => setCompare(event.target.checked)} />{t('statistics.compare')}</label>
          </div>
        </div>
        <div className="toolbar statistics-context">
          <small>{t('statistics.basis')}</small>
          {compare && <small role="status">{t('statistics.comparisonRange', { range: displayDate(comparison.dateFrom) + ' – ' + displayDate(comparison.dateTo) })}
            {previous.isError ? ' · ' + t('statistics.compareFailed') : ''}</small>}
        </div>
      </section>
      {open && (
        <FilterDrawer
          title={t('common.filters')} value={{ ...filters, ...period }} defaults={{ ...emptyFilters, ...period }}
          onClose={() => setOpen(false)} applyLabel={t('history.show')}
          validate={(value) => validRange(value) ? undefined : t('errors.statistics_range')}
          onApply={({ user, category, room, excludeCategory, ...dates }) => {
            if (dates.dateFrom !== period.dateFrom || dates.dateTo !== period.dateTo) {
              setPreset('custom')
              setCustom(dates)
            }
            setFilters({ user, category, room, excludeCategory })
          }}
        >
          {(draft, update) => (
            <>
              {(options.pending || options.failed) && <QueryState failed={options.failed} retry={options.retry} />}
              <label>{t('common.from')}<input type="date" required max={draft.dateTo} value={draft.dateFrom} onChange={(e) => update({ dateFrom: e.target.value })} /></label>
              <label>{t('common.to')}<input type="date" required min={draft.dateFrom} value={draft.dateTo} onChange={(e) => update({ dateTo: e.target.value })} /></label>
              <label>{t('common.members')}<select value={draft.user} onChange={(e) => update({ user: e.target.value })}>
                <option value="">{t('common.everyone')}</option>
                {members.data?.map(({ user, expand }) => <option key={user} value={user}>{expand?.user?.name || t('common.member')}</option>)}
              </select></label>
              <label>{t('common.category')}<select value={draft.category} onChange={(e) => update({ category: e.target.value })}>
                <option value="">{t('common.all')}</option>
                {options.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select></label>
              <label>{t('statistics.excludeCategory')}<select value={draft.excludeCategory} onChange={(e) => update({ excludeCategory: e.target.value })}>
                <option value="">{t('statistics.excludeNone')}</option>
                {options.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select></label>
              <label>{t('common.room')}<select value={draft.room} onChange={(e) => update({ room: e.target.value })}>
                <option value="">{t('common.all')}</option>
                {options.rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
              </select></label>
            </>
          )}
        </FilterDrawer>
      )}
      {!query.isSuccess ? <QueryState failed={query.isError} retry={query.refetch} /> : (
        <>
          <div className="statistics-overview">
            {period.dateTo > today && <p>{t('statistics.future')}</p>}
            {!daily.length && <p>{t('history.noCompletions')}</p>}
            <dl className="statistics-summary">
              {([['points', Star], ['count', ClipboardCheck]] as const).map(([key, Icon]) => (
                <div key={key}>
                  <dt><Icon aria-hidden="true" />{t('statistics.' + key)}</dt>
                  <dd>{formatPoints(total(daily, key))}</dd>
                  {compare && previous.isSuccess && (
                    <dd className="statistics-delta"><small>{new Intl.NumberFormat(formattingLocale(), { signDisplay: 'always', maximumFractionDigits: 2 }).format(total(daily, key) - total(prior, key))}</small></dd>
                  )}
                </div>
              ))}
              <div><dt><Users aria-hidden="true" />{t('statistics.perMember', { count: labels.length })}</dt><dd>{labels.length ? formatPoints(total(daily, 'points') / labels.length) : '–'}</dd></div>
              <div><dt><CalendarDays aria-hidden="true" />{t('statistics.mostActive')}</dt><dd>{mostActive ? displayDate(mostActive) : '–'}</dd></div>
            </dl>
          </div>
          {!!daily.length && (
            <>
              <section className="card statistics-trend">
                <header className="section-head">
                  <h2><Activity aria-hidden="true" />{t('statistics.trend')}</h2>
                  <div className="page-actions statistics-trend-controls">
                    <label><span className="visually-hidden">{t('statistics.metric')}</span><select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
                      <option value="points">{t('statistics.points')}</option><option value="count">{t('statistics.count')}</option>
                    </select></label>
                    <label><span className="visually-hidden">{t('statistics.interval')}</span><select value={selectedBucket} onChange={(e) => setBucket(e.target.value as Bucket)}>
                      {(['day', 'week', 'month'] as const).map((id) => <option key={id} value={id}>{t('statistics.bucket.' + id)}</option>)}
                    </select></label>
                  </div>
                </header>
                <Suspense fallback={<div className="skeleton" />}>
                  <StatisticsChart series={labels} data={[...buckets.values()]} />
                </Suspense>
                <details>
                  <summary>{t('statistics.dataTable')}</summary>
                  <table className="statistics-data">
                    <thead><tr>
                      <th scope="col">{t('statistics.interval')}</th>
                      <th scope="col">{t('common.member')}</th>
                      <th scope="col">{t('statistics.' + metric)}</th>
                    </tr></thead>
                    <tbody>{[...buckets].flatMap(([day, values]) => labels.map(([id, name]) => (
                      <tr key={day + '/' + id}>
                        <td>{displayDate(day)}</td>
                        <td>{name}</td>
                        <td>{formatPoints(Number(values['member:' + id]))}</td>
                      </tr>
                    )))}</tbody>
                  </table>
                </details>
              </section>
              <div className="statistics-breakdowns">
                <section className="card">
                  <h2><Users aria-hidden="true" />{t('common.members')}</h2>
                  <ul>{labels.map(([id, name]) => {
                    const personal = daily.filter((row) => row.id === id)
                    const fraction = metricTotal ? total(personal, metric) / metricTotal : 0
                    return <StatisticItem key={id} name={name} count={total(personal, 'count')} points={total(personal, 'points')}
                      portion={fraction} color={getMemberColor(memberColorIndex(id))}
                      share={new Intl.NumberFormat(formattingLocale(), { style: 'percent' }).format(fraction)} />
                  })}</ul>
                </section>
                {([['category', Tag, 'weekly.categoryBreakdown'], ['task', ListChecks, 'weekly.topTasks']] as const).map(([kind, Icon, title]) => {
                  const entries = rankedRows(kind)
                  return <section key={kind} className="card">
                    <h2><Icon aria-hidden="true" />{t(title)}</h2>
                    {entries.length ? <RankedStatistics key={JSON.stringify([period, filters, metric])} entries={entries}
                      total={metricTotal} metric={metric} showShare={kind === 'category'} />
                      : <p>{t('history.noCompletions')}</p>}
                  </section>
                })}
                <section className="card">
                  <h2><CalendarDays aria-hidden="true" />{t('statistics.weekDays')}</h2>
                  <ul className="statistics-weekdays" role="list">{weekDays.map((count, i) => {
                    const day = new Date(2026, 0, 5 + i)
                    return <li key={i}>
                      <span className="visually-hidden">{longWeekday.format(day)}</span>
                      <strong>{formatPoints(count)}</strong>
                      <span className="weekday-track" aria-hidden="true">
                        <span style={{ height: (count / peakWeekDay) * 100 + '%' }} />
                      </span>
                      <span aria-hidden="true" title={longWeekday.format(day)}>{shortWeekday.format(day)}</span>
                    </li>
                  })}</ul>
                </section>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

function RankedStatistics({ entries, total, metric, showShare }: {
  entries: Row[]; total: number; metric: Metric; showShare: boolean
}) {
  const { t } = useTranslation()
  const [page, setPage] = useState(0)
  const size = 8
  const pages = Math.ceil(entries.length / size)
  const index = Math.min(page, pages - 1)
  return <>
    <ul>{entries.slice(index * size, (index + 1) * size).map(row =>
      <StatisticItem key={row.id} name={row.label} count={row.count} points={row.points}
        portion={showShare ? row[metric] / (total || 1) : undefined} />)}</ul>
    {pages > 1 && <div className="toolbar statistics-pagination">
      <button className="icon-button" type="button" disabled={!index} aria-label={t('weekly.previous')} onClick={() => setPage(index - 1)}><ChevronLeft aria-hidden="true" /></button>
      <small role="status">{index + 1} / {pages}</small>
      <button className="icon-button" type="button" disabled={index + 1 === pages} aria-label={t('weekly.next')} onClick={() => setPage(index + 1)}><ChevronRight aria-hidden="true" /></button>
    </div>}
  </>
}

function validRange({ dateFrom, dateTo }: Period) {
  if (![dateFrom, dateTo].every((date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date.slice(0, 4) !== '0000')) return false
  const days = differenceInCalendarDays(parseISO(dateTo), parseISO(dateFrom))
  return days >= 0 && days < 366
}

function StatisticItem({ name, count, points, share, portion, color }: { name: string; count: number; points: number; share?: string; portion?: number; color?: string }) {
  const { t } = useTranslation()
  return <li><div className="user-score-entry"><span className="user-score-name">{name}</span><span className="user-score-meta">
    {t('weekly.completionCount', { count })} · {formatPoints(points)} {t('common.pointUnit')}{share ? ' · ' + share : ''}
  </span></div>{portion !== undefined && <progress aria-hidden="true" style={{ '--progress-color': color } as CSSProperties} value={portion} max={1} />}</li>
}
