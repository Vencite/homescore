import { useState, type ReactNode } from 'react'
import { ArrowRight, Check, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ROOM_ICONS } from '../components/RoomIcon'
import { categoryKindLabels, categoryName, type Room, type TaskCategory } from '../lib/tasks'

type Stage = { kind?: string; icon?: string }
type Action = 'update' | 'skip'
export type Draft = {
  version: 1
  map: Record<string, string>
  stage: Record<string, Stage>
  exclude: number[]
  choices: Record<number, { action: Action; approval: string }>
}
type Issue = { row: number; field: string; reason: string }
type Group = {
  key: string; field: 'category' | 'room'; kind?: string; name: string; variants: string[]
  rows: number[]; reason: string; can_create: boolean; staged?: boolean; mapped?: string
}
type Value = string | number | boolean
type Row = {
  row: number; name: string; status: 'new' | 'update' | 'skip' | 'excluded' | 'conflict' | 'invalid'
  issues?: Issue[]; target?: string; task_name?: string; category?: string; room?: string
  changes?: { field: string; current: Value; desired: Value }[]
  approval?: string; bulk?: boolean; actions?: Action[]
}
export type Report = {
  new: number; updated: number; skipped: number; invalid: number; references: number
  confirmation?: string; file_issue?: Issue; groups: Group[]; rows: Row[]
}

const sensitiveFields = new Set(['is_active', 'needs_done', 'counts_toward_weekly_goal'])

const fields: Record<string, string> = {
  name: 'common.name', category: 'common.category', room: 'common.room', points: 'common.points',
  description: 'catalog.taskNote', aliases: 'catalog.aliases', task_type: 'common.type', cadence_type: 'catalog.frequency',
  interval_days: 'catalog.targetInterval', min_gap_days: 'catalog.minInterval', estimated_minutes: 'catalog.estimatedTime',
  priority: 'catalog.priority', counts_toward_weekly_goal: 'catalog.countsTowardGoal', is_active: 'catalog.status',
  needs_done: 'catalog.marked', category_builtin_kind: 'common.kind', homescore_csv_v1: 'csv.version', homescore_csv_v2: 'csv.version',
  scope: 'workload.scope', active_months: 'workload.months', task_ref: 'workload.taskRef', covers: 'workload.covers',
}

function Page<T>({ items, render }: { items: T[]; render: (item: T) => ReactNode }) {
  const { t } = useTranslation()
  const [offset, setOffset] = useState(0)
  const size = 10
  const last = Math.max(0, Math.ceil(items.length / size) - 1)
  const page = Math.min(offset, last)
  return <>
    <ul className="csv-issues">{items.slice(page * size, (page + 1) * size).map(render)}</ul>
    {last > 0 && <div className="toolbar">
      <button type="button" disabled={!page} onClick={() => setOffset(page - 1)}>{t('weekly.previous')}</button>
      <span>{page + 1} / {last + 1}</span>
      <button type="button" disabled={page >= last} onClick={() => setOffset(page + 1)}>{t('weekly.next')}</button>
    </div>}
  </>
}

export function CSVReview({ report, draft, verified, disabled, rooms, categories, change }: {
  report: Report; draft: Draft; verified: boolean; disabled: boolean
  rooms: Room[]; categories: TaskCategory[]; change: (draft: Draft) => void
}) {
  const { t } = useTranslation()
  const [selected, setSelected] = useState<number[]>([])
  if (report.file_issue) return <p className="form-error" role="alert">
    {t('csv.row', { row: report.file_issue.row })} · {report.file_issue.field && <>{t(fields[report.file_issue.field])} · </>}
    {t('csv.reason.' + report.file_issue.reason)}
  </p>

  const groups = report.groups.filter((group) => !group.mapped || group.reason)
  const bulkRooms = groups.filter((group) => group.field === 'room' && group.can_create && !draft.stage[group.key])
  const conflicts = report.rows.filter((row) => row.target)
  const bulkRows = conflicts.filter((row) => row.bulk && row.status === 'conflict')
  const readyRows = report.rows.filter((row) => row.status === 'new' || row.status === 'skip' && !row.target)
  const invalid = report.rows.filter((row) => row.status === 'invalid' || row.status === 'excluded')
  const toExclude = selected.filter((number) => invalid.some((row) => row.row === number && row.status === 'invalid'))
  const resolved = report.groups.filter((group) => group.staged || group.mapped && !group.reason)

  function setRef(key: string, id?: string, stage?: Stage) {
    const next = { ...draft, map: { ...draft.map }, stage: { ...draft.stage } }
    delete next.map[key]
    delete next.stage[key]
    if (id) next.map[key] = id
    if (stage) next.stage[key] = stage
    change(next)
  }

  function decide(rows: Row[], action?: Action) {
    const choices = { ...draft.choices }
    for (const row of rows) {
      if (action && row.approval) choices[row.row] = { action, approval: row.approval }
      else delete choices[row.row]
    }
    change({ ...draft, choices })
  }

  const renderGroup = (group: Group) => <li key={group.key}>
    <ReferenceChoice group={group} draft={draft} rooms={rooms} categories={categories}
      disabled={disabled} resolve={(id, stage) => setRef(group.key, id, stage)} />
  </li>
  const unresolved = groups.filter((group) => !group.staged)
  return <>
    <div className="csv-counts" role="status">
      <span><strong>{report.new}</strong>{t('csv.new')}</span>
      <span><strong>{report.updated}</strong>{t('csv.updated')}</span>
      <span><strong>{report.skipped}</strong>{t('csv.skipped')}</span>
      <span><strong>{report.invalid}</strong>{t('csv.attention')}</span>
    </div>
    {!!unresolved.length && <section>
      <h3>{t('csv.references', { count: unresolved.length })}</h3>
      {!!bulkRooms.length && <details>
        <summary>{t('csv.createRooms', { count: bulkRooms.length })}</summary>
        <p>{bulkRooms.map((group) => group.name).join(' · ')}</p>
        <button type="button" disabled={disabled || !verified} onClick={() => change({
          ...draft, stage: { ...draft.stage, ...Object.fromEntries(bulkRooms.map((group) => [group.key, {}])) },
        })}><Plus size={17} aria-hidden="true" />{t('csv.stageRooms', { count: bulkRooms.length })}</button>
      </details>}
      <Page items={unresolved} render={renderGroup} />
    </section>}
    {!!resolved.length && <details>
      <summary>{t('csv.resolvedReferences', { count: resolved.length })}</summary>
      <Page items={resolved} render={renderGroup} />
    </details>}
    {!!conflicts.length && <section>
      <div className="toolbar">
        <h3>{t('csv.conflicts', { count: conflicts.length })}</h3>
        {!!bulkRows.length && <button type="button" disabled={disabled || !verified} onClick={() => decide(bulkRows, 'update')}>
          {t('csv.bulkUpdate', { count: bulkRows.length })}
        </button>}
      </div>
      <Page items={conflicts} render={(row) => <li key={row.row}>
        <TaskConflict row={row} disabled={disabled || !verified} decide={(action) => decide([row], action)} />
      </li>} />
    </section>}
    {!!invalid.length && <details>
      <summary>{t('csv.invalidRows', { count: invalid.length })}</summary>
      <Page items={invalid} render={(row) => <li key={row.row}>
        <label className="csv-row-select">
          <input type="checkbox" disabled={disabled || row.status === 'excluded'} checked={row.status === 'excluded' || selected.includes(row.row)}
            onChange={(event) => {
              const checked = event.target.checked
              setSelected((rows) => checked ? [...rows, row.row] : rows.filter((number) => number !== row.row))
            }} />
          <span>{t('csv.row', { row: row.row })}{row.name && ' · ' + row.name}</span>
        </label>
        {row.status === 'excluded' && <button type="button" disabled={disabled} onClick={() =>
          change({ ...draft, exclude: draft.exclude.filter((number) => number !== row.row) })}>{t('csv.restoreRow')}</button>}
        {row.issues?.map((issue) => <small key={issue.field + issue.reason}>
          {t(fields[issue.field])} · {t('csv.reason.' + issue.reason)}
        </small>)}
        {!row.issues && row.status !== 'excluded' && <small>{t('csv.resolveReference')}</small>}
      </li>} />
      {!!toExclude.length && <button type="button" disabled={disabled || !verified} onClick={() => {
        change({ ...draft, exclude: [...draft.exclude, ...toExclude] })
        setSelected([])
      }}>{t('csv.excludeSelected', { count: toExclude.length })}</button>}
    </details>}
    {!!readyRows.length && <details>
      <summary>{t('csv.readyRows', { count: readyRows.length })}</summary>
      <Page items={readyRows} render={(row) => <li key={row.row}>
        {t('csv.row', { row: row.row })} · {row.name} · {t(row.status === 'new' ? 'csv.new' : 'csv.skipped')}
      </li>} />
    </details>}
  </>
}

function ReferenceChoice({ group, draft, rooms, categories, disabled, resolve }: {
  group: Group; draft: Draft; rooms: Room[]; categories: TaskCategory[]; disabled: boolean
  resolve: (id?: string, stage?: Stage) => void
}) {
  const { t } = useTranslation()
  const stage = draft.stage[group.key]
  const [kind, setKind] = useState(stage?.kind ?? '')
  const [icon, setIcon] = useState(stage?.icon ?? '')
  const options = group.field === 'room'
    ? rooms.filter((ref) => ref.is_active).map((ref) => ({ id: ref.id, label: ref.name }))
    : categories.filter((ref) => ref.is_active).map((ref) => ({
      id: ref.id, label: categoryName(ref) + ' · ' + t(categoryKindLabels[ref.kind]),
    }))
  const mapping = draft.map[group.key] ?? ''
  return <>
    <div>
      <strong>{group.name}</strong> · {t(group.field === 'room' ? 'common.room' : 'common.category')}
      {group.kind && group.kind !== 'named' && ' · ' + t('category.' + group.kind)}
    </div>
    <details>
      <summary>{t('csv.affected', { count: group.rows.length })}</summary>
      <small>{group.rows.join(', ')}</small>
      {group.variants.length > 1 && <p>{group.variants.join(' · ')}</p>}
    </details>
    {stage && <p role="status">{t(group.staged ? 'csv.staged' : 'csv.provisional')}</p>}
    {!group.staged && group.reason && <small>{t('csv.reason.' + group.reason)}</small>}
    <label className="field">{t(group.field === 'room' ? 'csv.mapRoom' : 'csv.mapCategory')}
      <select aria-label={t(group.field === 'room' ? 'csv.mapRoom' : 'csv.mapCategory')} value={mapping} disabled={disabled} onChange={(event) => resolve(event.target.value)}>
        <option value="">{t('csv.resolveByName')}</option>
        {mapping && !options.some((ref) => ref.id === mapping) && <option value={mapping}>{t('csv.unavailable')}</option>}
        {options.map((ref) => <option key={ref.id} value={ref.id}>
          {ref.label}
        </option>)}
      </select>
    </label>
    {group.can_create && !stage && <details>
      <summary>{t(group.field === 'room' ? 'catalog.addRoom' : 'catalog.addCategory')}</summary>
      {group.field === 'category' && <label className="field">{t('common.kind')}
        <select value={kind} disabled={disabled} onChange={(event) => setKind(event.target.value)}>
          <option value="">{t('csv.chooseKind')}</option>
          {Object.entries(categoryKindLabels).map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
        </select>
      </label>}
      <details>
        <summary>{t('common.icon')}</summary>
        <div className="icon-picker-grid">
          {ROOM_ICONS.map((option) => <label key={option.value} className="icon-picker-option">
            <input type="radio" aria-label={option.value || t('catalog.noIcon')} disabled={disabled}
              checked={icon === option.value} onChange={() => setIcon(option.value)} />
            <span>{option.label ?? t('common.none')}</span>
          </label>)}
        </div>
      </details>
      <button type="button" disabled={disabled || group.field === 'category' && !kind} onClick={() => resolve(undefined, { kind, icon })}>
        <Plus size={17} aria-hidden="true" />{t('csv.stage')}
      </button>
    </details>}
    {!!stage && <button type="button" disabled={disabled} onClick={() => resolve()}>{t('csv.undoStage')}</button>}
  </>
}

function TaskConflict({ row, disabled, decide }: { row: Row; disabled: boolean; decide: (action?: Action) => void }) {
  const { t, i18n } = useTranslation()
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 20 })
  function format(field: string, value: Value) {
    if (typeof value === 'boolean') {
      if (field === 'is_active') return t(value ? 'catalog.activeRoom' : 'catalog.archived')
      return t(value ? 'csv.yes' : 'csv.no')
    }
    if (typeof value === 'number') {
      if (field === 'interval_days' && !value) return t('catalog.onDemand')
      return number.format(value) + (field === 'points' ? ' ' + t('common.pointUnit') : '')
    }
    if (field === 'cadence_type') return t(value === 'on_demand' ? 'catalog.onDemand' : 'catalog.recurring')
    if (field === 'task_type') return t('csv.type.' + value)
    return value || t('common.none')
  }
  const renderChange = (diff: NonNullable<Row['changes']>[number]) => <div className="csv-diff" key={diff.field}>
    <strong>{t(fields[diff.field])}</strong>
    <span>{format(diff.field, diff.current)}</span>
    <ArrowRight size={16} aria-label={t('csv.changedTo')} />
    <span>{format(diff.field, diff.desired)}</span>
  </div>
  const required = row.changes?.filter((diff) => sensitiveFields.has(diff.field)) ?? []
  const optional = row.changes?.filter((diff) => !sensitiveFields.has(diff.field)) ?? []
  return <>
    <strong>{row.task_name}</strong>
    <small>{[t('csv.row', { row: row.row }), row.category, row.room ?? t('common.noRoom')].filter(Boolean).join(' · ')}</small>
    {required.map(renderChange)}
    {optional.length <= 1 ? optional.map(renderChange) : <details>
      <summary>{t('csv.showChanges', { count: optional.length })}</summary>
      {optional.map(renderChange)}
    </details>}
    {!row.bulk && <small>{t('csv.sensitive')}</small>}
    <div className="toolbar">
      <button type="button" disabled={disabled || !row.actions?.includes('skip')} aria-pressed={row.status === 'skip'} onClick={() => decide(row.status === 'skip' ? undefined : 'skip')}>
        {row.status === 'skip' && <Check size={17} aria-hidden="true" />}{t('csv.skip')}
      </button>
      <button type="button" disabled={disabled || !row.actions?.includes('update')} aria-pressed={row.status === 'update'} onClick={() => decide(row.status === 'update' ? undefined : 'update')}>
        {row.status === 'update' && <Check size={17} aria-hidden="true" />}{t('csv.update')}
      </button>
    </div>
  </>
}
