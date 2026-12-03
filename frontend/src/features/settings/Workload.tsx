import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays, format, parseISO } from 'date-fns'
import { BarChart3, CalendarCheck, CalendarDays, Check, Clock, SlidersHorizontal, Tag, Target } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { RoomIcon } from '../../components/RoomIcon'
import { workloadTimeState } from '../../lib/workloadTime'
import { PeriodToolbar } from '../../components/ui/PeriodToolbar'
import { SettingsRow } from '../../components/ui/SettingsRow'
import { Dialog } from '../../components/ui/Dialog'
import { QueryState } from '../../components/ui/JournalRows'
import { ApiError, api, errorMessage } from '../../lib/api'
import { range } from '../../lib/calendar'
import { decimalInput, parseDecimal } from '../../lib/decimal'
import { categoryName, useCategoriesAll, useRoomsAll } from '../../lib/tasks'
import { useToast } from '../../lib/toast'
import { useUpsertWeeklyGoal } from '../../lib/weeklyGoals'

type Estimate = { points: number; minutes: number; goal_minutes: number; goal_tasks: number; goal_unknown: number; tasks: number; unknown: number }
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
function useBalance(week: string) {
  return useQuery({ queryKey: ['workload', week], queryFn: () => api<Balance>('/catalog/workload?week=' + encodeURIComponent(week)) })
}

type Options = { week: string; minutes_per_point_hundredths: number; include_non_goal: boolean; selected?: string[] }

export function Workload({ scoring, owner, onNavigate }: { scoring: boolean; owner: boolean; onNavigate: (path: string) => void }) {
  const { t } = useTranslation()
  const [selectedWeek, setWeek] = useState('')
  const current = useBalance('')
  const week = selectedWeek || current.data?.week || ''
  const balance = useBalance(selectedWeek)
  const move = (days: number) => setWeek(format(addDays(parseISO(week), days), 'yyyy-MM-dd'))
  const tab = (path: string, label: string) => <a className="nav-link" aria-current={scoring === path.endsWith('/punktacja') ? 'page' : undefined}
    href={path} onClick={(event) => {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        onNavigate(path)
      }
    }}>{label}</a>
  return <section className="card workload">
    <header className="section-head workload-header">
      <nav className="segments" aria-label={t('workload.title')}>
        {tab('/ustawienia/bilans', t('workload.balance'))}
        {owner && tab('/ustawienia/bilans/punktacja', t('common.scoring'))}
      </nav>
    </header>
    {week && <PeriodToolbar range={range(week)} previous={() => move(-7)} next={() => move(7)}
      preset={selectedWeek && <button type="button" className="icon-button" aria-label={t('completion.currentWeek')}
        onClick={() => setWeek('')}><CalendarDays aria-hidden="true" /></button>} />}
    {!balance.data ? <QueryState failed={balance.isError} retry={balance.refetch} /> : scoring
      ? owner ? <Calibration key={week} week={week} recurring={balance.data.recurring} /> : <p role="alert">{t('settings.ownerRequired')}</p>
      : <BalanceView key={week} value={balance.data} />}
  </section>
}

function BalanceView({ value }: { value: Balance }) {
  const { t, i18n } = useTranslation()
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 })
  const rooms = useRoomsAll('home')
  const categories = useCategoriesAll('home')
  const [group, setGroup] = useState<'rooms' | 'categories'>('rooms')
  const [goal, setGoal] = useState<string>()
  const [capacity, setCapacity] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [error,setError] = useState('')
  const upsert = useUpsertWeeklyGoal()
  const notify = useToast()
  const goalValue = goal === undefined ? value.target : parseDecimal(goal)
  const capacityValue = parseDecimal(capacity)
  const valid = Number.isFinite(goalValue) && goalValue >= 0 && goalValue <= 10000
  const simulatedDifference = value.recurring.points - goalValue * value.members
  const groups = value[group]
  const minutes = (n: number) => {
    const rounded = Math.round(Math.abs(n))
    const hours = Math.floor(rounded / 60)
    const rest = rounded % 60
    const text = hours ? t('workload.hours', { value: number.format(hours) }) : ''
    return (n <= -.5 ? '−' : '') + [text, !hours || rest ? t('workload.minutes', { value: number.format(rest) }) : ''].filter(Boolean).join(' ')
  }
  const timeState = workloadTimeState(value.recurring)
  const estimate = (row: Pick<Estimate, 'tasks' | 'unknown' | 'minutes'>, amount = row.minutes) => {
    const state = workloadTimeState(row)
    if (state === 'unknown') return t('workload.timeUnknown')
    if (state === 'partial') return t('workload.timeKnown', { value: minutes(amount) })
    return minutes(amount)
  }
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
    {!value.recurring.tasks && !value.unscheduled.tasks && <p>{t('workload.empty')}</p>}
    <header className="section-head">
      <h2>{t('workload.weeklyWork')}</h2>
      <button type="button" onClick={() => {
        setGoal(undefined)
        setCapacity('')
        setError('')
        setConfirm(true)
      }}><CalendarCheck aria-hidden="true" />{t('workload.setTarget')}</button>
    </header>
    <dl className="workload-metrics">
      <div><dt><Clock size={17} aria-hidden="true" /><span>{t('workload.estimatedTime')}</span></dt><dd>{timeState === 'unknown' ? t('workload.timeUnknown') : minutes(value.recurring.minutes)}</dd>
        {timeState === 'partial' && <small>{t('workload.partialEstimate')}</small>}
        <small>{t('workload.goalTime')}: {estimate({ tasks: value.recurring.goal_tasks, unknown: value.recurring.goal_unknown, minutes: value.recurring.goal_minutes })}</small></div>
      <div><dt><BarChart3 size={17} aria-hidden="true" /><span>{t('workload.recurringGoal')}</span></dt><dd>{points(value.recurring.points)}</dd>
        {value.suggested_target !== null && <small>{t('workload.suggested', { value: points(value.suggested_target) })}</small>}</div>
      <div><dt><Target size={17} aria-hidden="true" /><span>{t('workload.householdTarget')}</span></dt><dd>{points(value.household_target)}</dd>
        {value.target_percent !== null && <small>{t('workload.targetPercent', { value: number.format(value.target_percent) })}</small>}</div>
      <div><dt>{t('workload.difference')}</dt><dd>{difference(value.difference)}</dd></div>
    </dl>
    <div className="toolbar workload-averages">
      <small>{t('workload.members', { count: value.members })}</small>
      {value.members > 0 && <small>{t('workload.averages', {
        weekly: estimate(value.recurring, value.per_person.minutes), weeklyPoints: points(value.per_person.points),
        daily: estimate(value.recurring, value.per_day.minutes), dailyPoints: points(value.per_day.points),
      })}</small>}
    </div>
    {value.recurring.unknown > 0 && <a className="nav-link" href="/zadania/bez-czasu">
      {t('workload.unknown', { count: value.recurring.unknown })}
    </a>}
    {value.seasonal > 0 && <p>{t('workload.seasonalBalance')}</p>}
    {value.overlap > 0 && <p>{t('workload.overlap', { value: value.overlap })}</p>}
    <section className="stack">
      <header className="section-head">
        <h3>{t('workload.breakdown')}</h3>
        <div className="segments">
          <button aria-pressed={group === 'rooms'} onClick={() => setGroup('rooms')}>{t('common.rooms')}</button>
          <button aria-pressed={group === 'categories'} onClick={() => setGroup('categories')}>{t('common.categories')}</button>
        </div>
      </header>
      {!!groups.length && <table className="workload-breakdown" role="table">
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">{t(group === 'rooms' ? 'common.room' : 'common.category')}</th>
          <th scope="col" role="columnheader">{t('common.tasks')}</th>
          <th scope="col" role="columnheader">{t('workload.estimatedTime')}</th>
          <th scope="col" role="columnheader">{t('common.points')}</th>
        </tr></thead>
        <tbody role="rowgroup">{groups.map(row => {
          const icon = (group === 'rooms' ? rooms.data : categories.data)?.find(item => item.id === row.id)?.icon
          return <tr key={row.id} role="row">
            <th scope="row" role="rowheader"><span>{group === 'categories' && !icon ? <Tag size={18} aria-hidden="true" /> : <RoomIcon icon={icon} decorative />}
              {row.kind ? t('category.' + row.kind) : row.name || t('common.noRoom')}</span></th>
            <td role="cell"><small aria-hidden="true">{t('common.tasks')}</small>{number.format(row.tasks)}</td>
            <td role="cell"><small aria-hidden="true">{t('workload.estimatedTime')}</small>{estimate(row)}{row.unknown > 0 && <small>{t('workload.unknown', { count: row.unknown })}</small>}</td>
            <td role="cell"><small aria-hidden="true">{t('common.points')}</small>{points(row.points)}</td>
          </tr>
        })}</tbody>
      </table>}
    </section>
    {value.unscheduled.tasks > 0 && <div><h3>{t('workload.unscheduled')}</h3>
      <p>{t('workload.tasks', { count: value.unscheduled.tasks })} · {estimate(value.unscheduled)} · {points(value.unscheduled.points)}<br />{t('workload.perOneEach')}</p>
    </div>}
    {confirm && <Dialog title={t('workload.setTarget')} pending={upsert.isPending} onClose={() => setConfirm(false)}
      dirty={goalValue !== value.target || Boolean(capacity)} footer={dismiss => <>
        <button type="button" onClick={dismiss} disabled={upsert.isPending}>{t('common.cancel')}</button>
        <button type="button" className="primary-button" disabled={!valid || goalValue === value.target || upsert.isPending}
          onClick={() => void saveGoal()}>{t('weekly.saveGoal')}</button>
      </>}>
      <div className="sheet-body">
        <p>{range(value.week)} · {t('workload.currentGoal', { value: points(value.target) })}</p>
        <label>{t('weekly.pointsPerPerson')}<input data-initial-focus="true" inputMode="decimal" value={goal ?? decimalInput(value.target)}
          onChange={e => setGoal(e.target.value)} /></label>
        <label>{t('workload.dailyCapacity')}<input type="number" min="0" max="1440"
          value={capacity} onChange={e => setCapacity(e.target.value)} /></label>
        {valid && <p role="status">{t('workload.simulatedDifference', { value: difference(simulatedDifference) })}</p>}
        {value.members > 0 && capacity.trim() && Number.isFinite(capacityValue) && capacityValue >= 0 && capacityValue <= 1440 &&
          <p>{timeState === 'partial' || timeState === 'unknown' ? t('workload.capacityUnknown')
            : t('workload.capacityBalance', { value: (capacityValue >= value.per_day.minutes ? '+' : '') + minutes(capacityValue - value.per_day.minutes) })}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </Dialog>}
  </>
}

function Calibration({ week, recurring }: { week: string; recurring: Estimate }) {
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
  const [confirmation, setConfirmation] = useState<{
    options: Options; key: string; preview: Preview; token: string; stale: boolean
  }>()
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
  const optionsKey = JSON.stringify(options)
  const changed = Boolean(confirmation && (confirmation.key !== optionsKey ||
    (query.isSuccess && !query.isPlaceholderData && preview?.confirmation !== confirmation.token)))
  if (confirmation && changed && !confirmation.stale) {
    setConfirmation({ ...confirmation, stale: true })
  }
  const ready = valid && !query.isFetching && !query.isError && !query.isPlaceholderData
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
    if (!confirmation || confirmation.stale || changed || busy || !ready) return
    setBusy(true)
    setError('')
    try {
      const result = await api<{ updated: number }>('/catalog/scoring/apply', 'POST', { ...confirmation.options, confirmation: confirmation.token })
      setConfirmation(undefined)
      notify({ text: t('workload.applied', { value: result.updated }) })
      void cache.invalidateQueries({ queryKey: ['tasks'] })
      void cache.invalidateQueries({ queryKey: ['recommendations'] })
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'calibration_changed') {
        setConfirmation({ ...confirmation, stale: true })
      } else {
        setError(errorMessage(failure, t('workload.calibrationFailed')))
      }
    } finally {
      await cache.invalidateQueries({ queryKey: ['workload'] })
      setBusy(false)
    }
  }
  return <>
    <SettingsRow icon={SlidersHorizontal} title={t('workload.rate')}>
      <input aria-label={t('workload.rate')} inputMode="decimal" value={rate} onChange={event => setRate(event.target.value)} />
    </SettingsRow>
    <SettingsRow icon={Target} title={t('workload.includeNonGoal')}>
      <label className="settings-toggle"><input type="checkbox" aria-label={t('workload.includeNonGoal')} checked={include}
        onChange={event => { setInclude(event.target.checked); setSelection(undefined) }} /></label>
    </SettingsRow>
    <div className="workload-controls">

        <label>{t('common.room')}<select value={room} onChange={event => { setRoom(event.target.value); setPage(0) }}>
          <option value="">{t('common.all')}</option>
          {rooms.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>{t('common.category')}<select value={category} onChange={event => { setCategory(event.target.value); setPage(0) }}>
          <option value="">{t('common.all')}</option>
          {categories.data?.map(item => <option key={item.id} value={item.id}>{categoryName(item)}</option>)}
        </select></label>

    </div>
    {!valid ? <p role="alert">{t('workload.rateRange')}</p> : preview ? <>
      <div className="toolbar workload-calibration-summary">
        <strong>{t('workload.projectedPoints', { before: number.format(preview.current_points), after: number.format(preview.proposed_points) })}</strong>
        <small>{workloadTimeState(recurring) === 'unknown' ? t('workload.timeUnknown') : workloadTimeState(recurring) === 'partial'
          ? t('workload.timeKnown', { value: t('workload.minutes', { value: number.format(preview.minutes) }) })
          : t('workload.minutes', { value: number.format(preview.minutes) })}</small>
      </div>
      {query.isError && <QueryState failed retry={query.refetch} />}
      <small aria-live="polite">{t('workload.calibrationCounts', { selected: preview.selected, unknown: preview.unknown, archived: preview.archived, excluded: preview.excluded })}</small>
      {!query.isFetching && unavailable.length > 0 && <button type="button" onClick={() => setSelection(selection?.filter(id => offered.has(id)))}>
        {t('workload.clearUnavailable')}
      </button>}
      <label><input type="checkbox" checked={allMatching} disabled={!matches.length || busy}
        onChange={event => select(matches.map(row => row.id), event.target.checked)} />{t('workload.selectMatching')}</label>
      {!matches.length && <p>{t('workload.noProposals')}</p>}
      <ul className="workload-rows scoring-rows ranked-list">{matches.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(row => <li key={row.id}>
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
      <div className="page-actions"><button className="primary-button" disabled={!preview.confirmation || !ready || busy} onClick={() => {
        if (!preview.confirmation) return
        setError('')
        setConfirmation({ options, key: optionsKey, preview, token: preview.confirmation, stale: false })
      }}>
        <Check size={17} />{t('workload.apply')}
      </button></div>
    </> : <QueryState failed={query.isError} retry={query.refetch} />}
    {confirmation && <Dialog title={t('workload.apply')} pending={busy} onClose={() => setConfirmation(undefined)}>
      <div className="sheet-body">
        <p>{t('workload.applyCount', { value: confirmation.preview.changed })}</p>
        {(confirmation.stale || changed || error) && <p className="form-error" role="alert">
          {confirmation.stale || changed ? t('errors.calibration_changed') : error}
        </p>}
        <div className="sheet-actions">
          <button type="button" disabled={busy} onClick={() => setConfirmation(undefined)}>{t('common.cancel')}</button>
          <button type="button" className="primary-button" disabled={confirmation.stale || changed || !ready || busy}
            onClick={() => void apply()}>{t('common.saveChanges')}</button>
        </div>
      </div>
    </Dialog>}
  </>
}
