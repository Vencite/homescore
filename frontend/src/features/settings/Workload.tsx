import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BarChart3, CalendarCheck, Check, Clock, Target } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../components/ui/Dialog'
import { QueryState } from '../../components/ui/JournalRows'
import { api, errorMessage } from '../../lib/api'
import { monday, range } from '../../lib/calendar'
import { decimalInput, parseDecimal } from '../../lib/decimal'
import { categoryName, useCategoriesAll, useRoomsAll } from '../../lib/tasks'
import { useToast } from '../../lib/toast'
import { useUpsertWeeklyGoal } from '../../lib/weeklyGoals'

type Estimate = { points: number; minutes: number; goal_minutes: number; tasks: number; unknown: number }
type Group = Estimate & { id: string; name: string; kind?: string }
type Balance = {
  week: string; members: number; target: number; household_target: number; difference: number
  target_percent: number | null; suggested_target: number | null; overlap: number; seasonal: number
  recurring: Estimate; unscheduled: Estimate; per_person: Estimate; per_day: Estimate
  rooms: Group[]; categories: Group[]
}
type Proposal = { id: string; name: string; room: string; category: string; minutes: number; current: number; proposed: number }
type Preview = {
  rows: Proposal[]; selected: number; changed: number; archived: number; excluded: number; unknown: number
  current_points: number; proposed_points: number; minutes: number; confirmation?: string
}
type Options = { week: string; minutes_per_point_hundredths: number; include_non_goal: boolean; selected?: string[] }

export function Workload({ scoring, owner, onNavigate }: { scoring: boolean; owner: boolean; onNavigate: (path: string) => void }) {
  const { t } = useTranslation()
  const [week, setWeek] = useState('')
  const tab = (path: string, label: string) => <a className="nav-link" aria-current={scoring === path.endsWith('/punktacja') ? 'page' : undefined}
    href={path} onClick={(event) => {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        onNavigate(path)
      }
    }}>{label}</a>
  return <section className="card workload">
    <nav className="segments" aria-label={t('workload.title')}>
      {tab('/ustawienia/bilans', t('workload.balance'))}
      {owner && tab('/ustawienia/bilans/punktacja', t('common.scoring'))}
    </nav>
    <label className="field">{t('completion.dayInWeek')}
      <input type="date" value={week} onChange={(event) => setWeek(event.target.value ? monday(event.target.value) : '')} />
    </label>
    {scoring ? owner ? <Calibration key={week} week={week} /> : <p role="alert">{t('settings.ownerRequired')}</p> : <BalanceView week={week} />}
  </section>
}

function BalanceView({ week }: { week: string }) {
  const { t, i18n } = useTranslation()
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 })
  const balance = useQuery({ queryKey: ['workload', week], queryFn: () => api<Balance>('/catalog/workload?week=' + encodeURIComponent(week)) })
  const [group, setGroup] = useState<'rooms' | 'categories'>('rooms')
  const [goal, setGoal] = useState('')
  const [capacity, setCapacity] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [error,setError] = useState('')
  const upsert = useUpsertWeeklyGoal()
  const notify = useToast()
  const value = balance.data
  if (!value) return <QueryState failed={balance.isError} retry={balance.refetch} />
  const goalValue = goal === '' ? value.target : parseDecimal(goal)
  const capacityValue = parseDecimal(capacity)
  const valid = Number.isFinite(goalValue) && goalValue >= 0 && goalValue <= 10000
  const simulatedDifference = value.recurring.points - goalValue * value.members
  const groups = value[group]
  const minutes = (n: number) => t('workload.minutes', { value: number.format(n) })
  const points = (n: number) => number.format(n) + ' ' + t('common.pointUnit')
  const difference = (n: number) => (n > 0 ? '+' : '') + points(n)
  async function saveGoal() {
    if (!value || !valid) return
    try {
      await upsert.mutateAsync({ week_start: value.week, target_points: goalValue })
      setConfirm(false)
      notify({ text: t('weekly.goalSaved') })
    } catch (failure) {
      setError(errorMessage(failure,t('weekly.saveGoalFailed')))
    }
  }
  return <>
    <div className="toolbar"><h2>{range(value.week)}</h2><small>{t('workload.members', { count: value.members })}</small></div>
    {!value.recurring.tasks && !value.unscheduled.tasks && <p>{t('workload.empty')}</p>}
    <dl className="workload-metrics">
      <div><dt><Clock size={17} />{t('workload.recurringTime')}</dt><dd>{minutes(value.recurring.minutes)}</dd></div>
      <div><dt><Clock size={17} />{t('workload.goalTime')}</dt><dd>{minutes(value.recurring.goal_minutes)}</dd></div>
      <div><dt><BarChart3 size={17} />{t('workload.recurringGoal')}</dt><dd>{points(value.recurring.points)}</dd></div>
      <div><dt><Target size={17} />{t('workload.householdTarget')}</dt><dd>{points(value.household_target)}</dd></div>
      <div><dt>{t('workload.difference')}</dt><dd>{difference(value.difference)}</dd></div>
    </dl>
    {value.members > 0 && <p>{t('workload.averages', {
      weekly: minutes(value.per_person.minutes), weeklyPoints: points(value.per_person.points),
      daily: minutes(value.per_day.minutes), dailyPoints: points(value.per_day.points),
    })}</p>}
    <div className="toolbar">
      {value.target_percent !== null && <small>{t('workload.targetPercent', { value: number.format(value.target_percent) })}</small>}
      {value.suggested_target !== null && <small>{t('workload.suggested', { value: points(value.suggested_target) })}</small>}
    </div>
    {value.recurring.unknown + value.unscheduled.unknown > 0 && <a className="nav-link" href="/zadania/bez-czasu">
      {t('workload.unknown', { count: value.recurring.unknown + value.unscheduled.unknown })}
    </a>}
    {value.seasonal > 0 && <p>{t('workload.seasonalBalance')}</p>}
    {value.overlap > 0 && <p>{t('workload.overlap', { value: value.overlap })}</p>}
    <section className="stack">
      <h3>{t('workload.breakdown')}</h3>
      <div className="segments">
        <button aria-pressed={group === 'rooms'} onClick={() => setGroup('rooms')}>{t('common.rooms')}</button>
        <button aria-pressed={group === 'categories'} onClick={() => setGroup('categories')}>{t('common.categories')}</button>
      </div>
      <ul className="workload-rows">{groups.map(row => <li key={row.id}>
        <strong>{row.kind ? t('category.' + row.kind) : row.name || t('common.noRoom')}</strong>
        <span>{minutes(row.minutes)} · {points(row.points)} · {t('workload.tasks', { count: row.tasks })}</span>
        {row.unknown > 0 && <small>{t('workload.unknown', { count: row.unknown })}</small>}
      </li>)}</ul>
    </section>
    {value.unscheduled.tasks > 0 && <div><h3>{t('workload.unscheduled')}</h3>
      <p>{t('workload.tasks', { count: value.unscheduled.tasks })} · {minutes(value.unscheduled.minutes)} {t('workload.perOneEach')}</p>
    </div>}
    <section className="stack">
      <h3>{t('workload.simulation')}</h3>
      <div className="field-pair">
        <label>{t('weekly.pointsPerPerson')}<input inputMode="decimal" value={goal} placeholder={decimalInput(value.target)} onChange={(e) => setGoal(e.target.value)} /></label>
        <label>{t('workload.dailyCapacity')}<input type="number" min="0" max="1440" value={capacity} onChange={(e) => setCapacity(e.target.value)} /></label>
      </div>
      {valid && <p>{t('workload.simulatedDifference', { value: difference(simulatedDifference) })}</p>}
      {value.members > 0 && Number.isFinite(capacityValue) && capacityValue >= 0 && capacityValue <= 1440 &&
        <p>{t('workload.capacityBalance', { value: (capacityValue >= value.per_day.minutes ? '+' : '') + minutes(capacityValue - value.per_day.minutes) })}</p>}
      <button type="button" disabled={!valid || goalValue === value.target} onClick={() => { setError(''); setConfirm(true) }}>
        <CalendarCheck size={17} />{t('workload.setTarget')}
      </button>
    </section>
    {confirm && <Dialog title={t('workload.setTarget')} pending={upsert.isPending} onClose={() => setConfirm(false)}>
      <div className="sheet-body">
        <p>{range(value.week)} · {points(goalValue)} {t('workload.each')}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" disabled={upsert.isPending} onClick={() => void saveGoal()}>{t('weekly.saveGoal')}</button>
      </div>
    </Dialog>}
  </>
}

function Calibration({ week }: { week: string }) {
  const { t, i18n } = useTranslation()
  const cache = useQueryClient()
  const notify = useToast()
  const rooms = useRoomsAll('home')
  const categories = useCategoriesAll('home')
  const [rate, setRate] = useState('6')
  const [include, setInclude] = useState(false)
  const [selection, setSelection] = useState<string[]>()
  const [room, setRoom] = useState('')
  const [category, setCategory] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)
  const n = parseDecimal(rate)
  const hundredths = Math.round(n * 100)
  const valid = Number.isFinite(n) && Math.abs(n * 100 - hundredths) < .000001 && hundredths >= 25 && hundredths <= 6000
  const options: Options = { week, minutes_per_point_hundredths: hundredths, include_non_goal: include, selected: selection }
  const query = useQuery({
    queryKey: ['workload', 'calibration', options],
    queryFn: () => api<Preview>('/catalog/scoring/preview', 'POST', options), enabled: valid,
    placeholderData: (previous) => previous,
  })
  const preview = query.data
  const matches = preview?.rows.filter(row => (!room || row.room === room) && (!category || row.category === category)) ?? []
  const selected = new Set(selection ?? preview?.rows.map(row => row.id))
  const offered = new Set(preview?.rows.map(row => row.id))
  const unavailable = selection?.filter(id => !offered.has(id)) ?? []
  const allMatching = matches.length > 0 && matches.every(row => selected.has(row.id))
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 })
  const pageSize = 15
  const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1)
  const currentPage = Math.min(page, last)
  function select(ids: string[], checked: boolean) {
    const next = new Set(selected)
    for (const id of ids) {
      if (checked) next.add(id)
      else next.delete(id)
    }
    setSelection([...next].sort())
  }
  async function apply() {
    if (!preview?.confirmation || busy || query.isFetching) return
    setBusy(true)
    setError('')
    try {
      const result = await api<{ updated: number }>('/catalog/scoring/apply', 'POST', { ...options, confirmation: preview.confirmation })
      setConfirm(false)
      notify({ text: t('workload.applied', { value: result.updated }) })
      void cache.invalidateQueries({ queryKey: ['tasks'] })
      void cache.invalidateQueries({ queryKey: ['recommendations'] })
    } catch (failure) {
      setError(errorMessage(failure, t('workload.calibrationFailed')))
    } finally {
      await cache.invalidateQueries({ queryKey: ['workload'] })
      setBusy(false)
    }
  }
  return <>
    <div className="field-pair">
      <label>{t('workload.rate')}<input inputMode="decimal" value={rate} onChange={event => setRate(event.target.value)} /></label>
      <label><input type="checkbox" checked={include} onChange={event => { setInclude(event.target.checked); setSelection(undefined) }} />{t('workload.includeNonGoal')}</label>
    </div>
    {!valid ? <p role="alert">{t('workload.rateRange')}</p> : preview ? <>
      <div className="field-pair">
        <label>{t('common.room')}<select value={room} onChange={event => { setRoom(event.target.value); setPage(0) }}>
          <option value="">{t('common.all')}</option>
          {rooms.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>{t('common.category')}<select value={category} onChange={event => { setCategory(event.target.value); setPage(0) }}>
          <option value="">{t('common.all')}</option>
          {categories.data?.map(item => <option key={item.id} value={item.id}>{categoryName(item)}</option>)}
        </select></label>
      </div>
      <p>{t('workload.calibrationSummary', { before: number.format(preview.current_points), after: number.format(preview.proposed_points), minutes: number.format(preview.minutes) })}</p>
      <small aria-live="polite">{t('workload.calibrationCounts', { selected: preview.selected, unknown: preview.unknown, archived: preview.archived, excluded: preview.excluded })}</small>
      {!query.isFetching && unavailable.length > 0 && <button type="button" onClick={() => setSelection(selection?.filter(id => offered.has(id)))}>
        {t('workload.clearUnavailable')}
      </button>}
      <label><input type="checkbox" checked={allMatching} disabled={!matches.length || busy}
        onChange={event => select(matches.map(row => row.id), event.target.checked)} />{t('workload.selectMatching')}</label>
      {!matches.length && <p>{t('workload.noProposals')}</p>}
      <ul className="workload-rows">{matches.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(row => <li key={row.id}>
        <label><input type="checkbox" checked={selected.has(row.id)} disabled={busy} onChange={event => select([row.id], event.target.checked)} />{row.name}</label>
        <small>{rooms.data?.find(item => item.id === row.room)?.name ?? t('common.noRoom')} · {t('workload.minutes', { value: row.minutes })}</small>
        <span>{number.format(row.current)} → {number.format(row.proposed)} {t('common.pointUnit')}
          {' '}({row.proposed > row.current ? '+' : ''}{number.format(row.proposed - row.current)})</span>
      </li>)}</ul>
      {last > 0 && <div className="toolbar">
        <button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>{t('weekly.previous')}</button>
        <span>{currentPage + 1} / {last + 1}</span>
        <button disabled={currentPage === last} onClick={() => setPage(currentPage + 1)}>{t('weekly.next')}</button>
      </div>}
      <button className="primary-button" disabled={!preview.confirmation || query.isFetching || busy} onClick={() => { setError(''); setConfirm(true) }}>
        <Check size={17} />{t('workload.apply')}
      </button>
      {confirm && <Dialog title={t('workload.apply')} pending={busy} onClose={() => setConfirm(false)}>
        <div className="sheet-body">
          <p>{t('workload.applyCount', { value: preview.changed })}</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" disabled={!preview.confirmation || query.isFetching || busy} onClick={() => void apply()}>{t('common.saveChanges')}</button>
        </div>
      </Dialog>}
    </> : <QueryState failed={query.isError} retry={query.refetch} />}
  </>
}
