import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { addDays, format, parseISO } from 'date-fns'
import { BarChart3, CalendarCheck, Clock, Tag, Target, Scale } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { RoomIcon } from '../../components/RoomIcon'
import { workloadTimeState } from '../../lib/workloadTime'
import { PeriodToolbar } from '../../components/ui/PeriodToolbar'
import { Dialog } from '../../components/ui/Dialog'
import { QueryState } from '../../components/ui/JournalRows'
import { api, errorMessage } from '../../lib/api'
import { range } from '../../lib/calendar'
import { decimalInput, parseDecimal } from '../../lib/decimal'
import { useCategoriesAll, useRoomsAll } from '../../lib/tasks'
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
function useBalance(week: string) {
  return useQuery({ queryKey: ['workload', week], queryFn: () => api<Balance>('/catalog/workload?week=' + encodeURIComponent(week)) })
}

export function Workload() {
  const { t } = useTranslation()
  const [selectedWeek, setWeek] = useState('')
  const current = useBalance('')
  const week = selectedWeek || current.data?.week || ''
  const balance = useBalance(selectedWeek)
  const move = (days: number) => setWeek(format(addDays(parseISO(week), days), 'yyyy-MM-dd'))
  return <section className="card workload">
    {week && <PeriodToolbar range={range(week)} previous={() => move(-7)} next={() => move(7)}
      current={selectedWeek ? { label: t('weekly.current'), onClick: () => setWeek('') } : undefined} />}
    {!balance.data ? <QueryState failed={balance.isError} retry={balance.refetch} /> : <BalanceView key={week} value={balance.data} />}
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
      <h2><Scale aria-hidden="true" />{t('workload.weeklyWork')}</h2>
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
