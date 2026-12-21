import { FilterLayout } from '../components/ui/FilterLayout'
import { CatalogueDelete } from '../components/ui/CatalogueDelete'
import { ViewSettings } from '../components/ui/ViewSettings'
import { useViewSettings } from '../lib/useViewSettings'
import { categoryName } from '../lib/tasks'
import { displayDate } from '../lib/calendar'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { SlidersHorizontal, ChevronRight, Search, Archive, CalendarClock, CircleCheck, CircleHelp, Flag, Repeat, Zap } from 'lucide-react'
import { RoomIcon } from '../components/RoomIcon'
import { OverflowMenu } from '../components/ui/OverflowMenu'
import { CompletionSheet } from '../features/completions/CompletionSheet'
import { ReminderComposer } from '../features/reminders/Reminders'
import { useHouseholdMembers } from '../lib/taskLogs'
import { groupKeys, groupRows, readCatalogView, sortCatalog, sortKeys, standardView, type CatalogView } from '../lib/catalogView'
import { useToast } from '../lib/toast'
import { errorMessage } from '../lib/api'
import { matchesTask } from '../lib/taskSearch'
import { describeLastDone } from '../lib/taskStatus'
import { useRecommendations } from '../lib/recommendations'
import {
  useCategories,
  useCategoriesAll,
  useRoomsAll,
  useRooms,
  useTasks,
  useToggleTaskActive,
  useUpdateTask,
  type Task,
} from '../lib/tasks'
import { CatalogActions } from './CatalogCSV'
import { TaskFormSheet } from './TaskFormSheet'
import { TaskRow, QueryState } from '../components/ui/JournalRows'
import { FilterDrawer } from '../components/ui/FilterDrawer'
import { Dialog } from '../components/ui/Dialog'

const statusIcons = new Map([
  ['due', CalendarClock], ['needed', Flag], ['no_history', CircleHelp],
  ['ok', CircleCheck], ['on_demand', Zap], ['archived', Archive],
])

const defaultFilters = { room: '', category: '', status: '', type: '', quick: false, archived: false }

export function TaskCatalog({ householdId, path, userId }: { householdId: string; path: string; userId: string }) {
  const { t, i18n } = useTranslation()
  const notify = useToast()
  const storageKey = 'homescore:catalog-view:v1:' + JSON.stringify([householdId, userId])
  const [view, setView] = useViewSettings(storageKey, standardView, readCatalogView)
  const [collapsed, setCollapsed] = useState<string[]>([])
  function changeView(next: CatalogView) {
    if (next.group !== view.group && editing) {
      if (!canLeaveEditor()) return
      setEditing(undefined)
    }
    setView(next)
  }
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState(path === '/dzisiaj' || path === '/zalegle' ? 'todo' : 'all')
  const [applied, setApplied] = useState({ ...defaultFilters, room: path.startsWith('/pomieszczenia/') ? path.slice('/pomieszczenia/'.length) : '', status: path === '/zalegle' ? 'due' : '', quick: path === '/szybkie' || path === '/szybkie-punkty' })
  const { room, category, status, type, quick, archived } = applied
  const [filters, setFilters] = useState(false)
  const [removing, setRemoving] = useState<Task | null>(null)
  const [delegating, setDelegating] = useState<Task | null>(null)
  const [reminding, setReminding] = useState<Task | null>(null)
  const members = useHouseholdMembers(householdId)
  const canRemind = members.data?.some(({ active, user }) => active && user !== userId)
  const [action, setAction] = useState<Task | null>(null)
  const [editing, setEditing] = useState<Task | null | undefined>()
  const tasks = useTasks(householdId, true)
  const ranked = useRecommendations('')
  const rooms = useRooms(householdId)
  const categories = useCategories(householdId)
  const allRooms = useRoomsAll(householdId)
  const allCategories = useCategoriesAll(householdId)
  const roomByID = new Map((allRooms.data ?? rooms.data ?? []).map((item) => [item.id, item]))
  const categoryByID = new Map((allCategories.data ?? categories.data ?? []).map((item) => [item.id, item]))
  const toggle = useToggleTaskActive(householdId)
  const update = useUpdateTask(householdId)
  const ready = tasks.isSuccess && rooms.isSuccess && categories.isSuccess
  const statusLabels = {
    due: 'taskStatus.due', needed: 'catalog.marked', no_history: 'taskStatus.noHistory',
    ok: 'taskStatus.ok', on_demand: 'catalog.asNeeded', outside_season: 'workload.outsideSeason',
  }
  const chips = [
    { field: 'room', value: room, label: roomByID.get(room)?.name ?? t('catalog.missingRoom') },
    { field: 'category', value: category, label: categoryByID.has(category) ? categoryName(categoryByID.get(category)!) : t('catalog.missingCategory') },
    { field: 'status', value: status, label: t(statusLabels[status as keyof typeof statusLabels] ?? 'catalog.status') },
    { field: 'type', value: tab !== 'onDemand' && type, label: t(type === 'interval' ? 'catalog.recurring' : 'catalog.onDemand') },
    { field: 'archived', value: tab !== 'todo' && archived, label: t('catalog.showArchived') },
    { field: 'quick', value: quick, label: t('catalog.underFive') },
  ].filter(({ value }) => Boolean(value))
  const count = chips.length
  const source =
    tab === 'todo'
      ? ranked.data?.map((item) => item.task)
      : tasks.data?.slice().sort((a, b) => a.name.localeCompare(b.name, 'pl') || a.id.localeCompare(b.id))
  const list = source?.filter(
    (task) =>
      (task.is_active || archived) &&
      (path !== '/zadania/bez-czasu' || task.estimated_minutes === 0) &&
      (!room || task.room === room) &&
      (!category || task.category === category) &&
      (!status || task.statusInfo.status === status) &&
      (tab === 'onDemand' || !type || task.cadence_type === type) &&
      (!quick || (task.estimated_minutes > 0 && task.estimated_minutes <= 5)) &&
      (tab !== 'onDemand' || task.cadence_type === 'on_demand') &&
      matchesTask(task, search),
  )
  function canLeaveEditor() {
    const draft = document.querySelector<HTMLElement>('[data-inline-draft]')?.dataset.inlineDraft
    return draft !== 'pending' && (draft !== 'dirty' || window.confirm(t('dialog.discardSummary')))
  }
  function createTask() {
    if (ready && canLeaveEditor()) setEditing(null)
  }
  function closeEditor(id: string) {
    setEditing(undefined)
    requestAnimationFrame(() => (document.getElementById('edit-task-' + id) ?? document.getElementById('catalog-search'))?.focus())
  }
  const sorted = sortCatalog(list ?? [], view, i18n.language)
  const visible = editing && !sorted.some((task) => task.id === editing.id) ? [editing, ...sorted] : sorted
  const groups = groupRows(visible, (row) => {
    const task = row.id === editing?.id ? editing : row
    if (view.group === 'room') {
      const room = roomByID.get(task.room) ?? task.expand?.room
      return { id: task.room || '', label: room?.name ?? t(task.room ? 'catalog.missingRoom' : 'common.noRoom'), order: room?.sort_order ?? Infinity }
    }
    if (view.group === 'category') {
      const category = categoryByID.get(task.category) ?? task.expand?.category
      return { id: task.category, label: category ? categoryName(category) : t('catalog.missingCategory'), order: category?.sort_order ?? Infinity }
    }
    if (view.group === 'status') {
      const id = task.is_active ? task.statusInfo.status : 'archived'
      const statuses = ['due', 'needed', 'no_history', 'ok', 'on_demand', 'outside_season', 'archived']
      const labels = ['taskStatus.due', 'catalog.marked', 'taskStatus.noHistory', 'taskStatus.ok', 'catalog.asNeeded', 'workload.outsideSeason', 'catalog.archived']
      const index = statuses.indexOf(id)
      return { id, label: t(labels[index] ?? 'catalog.status'), order: index < 0 ? Infinity : index }
    }
    if (view.group === 'cadence') return { id: task.cadence_type, label: t(task.cadence_type === 'interval' ? 'catalog.recurring' : 'catalog.onDemand'), order: task.cadence_type === 'interval' ? 0 : 1 }
    return { id: '', label: '', order: 0 }
  }, i18n.language)
  const matchingIds = new Set(sorted.map(({ id }) => id))
  function editTask(task: Task) {
    if (canLeaveEditor()) setEditing(task)
  }
  function mark(task: Task) {
    update.mutate({ taskId: task.id, patch: { needs_done: !task.needs_done } }, {
      onSuccess: () => notify({ text: t('catalog.taskSaved') }),
      onError: () => notify({ text: t('catalog.updateTaskFailed'), variant: 'error' }),
    })
  }
  function changeActive(task: Task) {
    toggle.mutate({ taskId: task.id, active: !task.is_active }, {
      onSuccess: () => {
        notify({ text: t(task.is_active ? 'catalog.archiveNotice' : 'catalog.restored', { name: task.name }) })
        setAction(null)
      },
      onError: (failure) => notify({ text: errorMessage(failure,t('catalog.updateTaskFailed')), variant: 'error' }),
    })
  }
  const query = tab === 'todo' ? ranked : tasks
  const panel = filters && (
    <FilterDrawer
      title={t('catalog.taskFilters')} value={applied} defaults={defaultFilters}
      applyLabel={t('catalog.showTasks')} onApply={setApplied} onClose={() => setFilters(false)}
    >
      {({ room, category, status, type, quick, archived }, update) => (
        <>
          <label>
            {t('common.room')}
            <select value={room} onChange={(e) => update({ room: e.target.value })}>
              <option value="">{t('common.all')}</option>
              {rooms.data?.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('common.category')}
            <select value={category} onChange={(e) => update({ category: e.target.value })}>
              <option value="">{t('common.all')}</option>
              {categories.data?.map((i) => (
                <option key={i.id} value={i.id}>
                  {categoryName(i)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('catalog.status')}
            <select value={status} onChange={(e) => update({ status: e.target.value })}>
              {Object.entries({
                '': t('common.all'),
                due: t('taskStatus.due'),
                needed: t('catalog.marked'),
                no_history: t('taskStatus.noHistory'),
                ok: t('taskStatus.ok'),
                on_demand: t('catalog.asNeeded'),
              }).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('common.type')}
            <select disabled={tab === 'onDemand'} value={tab === 'onDemand' ? 'on_demand' : type} onChange={(e) => update({ type: e.target.value })}>
              <option value="">{t('common.all')}</option>
              <option value="interval">{t('catalog.recurring')}</option>
              <option value="on_demand">{t('catalog.onDemand')}</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={quick} onChange={(e) => update({ quick: e.target.checked })} /> {' ' + t('catalog.underFive')}
          </label>
          <label>
            <input type="checkbox" disabled={tab === 'todo'} checked={tab !== 'todo' && archived} onChange={(e) => update({ archived: e.target.checked })} />{' '}
            {t('catalog.showArchived')}
          </label>
        </>
      )}
    </FilterDrawer>
  )
  const content = (
    <div className="stack catalog-list">
      <div className="toolbar catalog-tools">
        <div className="catalog-search">
          <Search size={17} aria-hidden="true" />
          <input
            id="catalog-search"
            aria-label={t('completion.searchTask')}
            placeholder={t('dashboard.search')}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="toolbar catalog-tools-actions">
          <button className="catalog-filter" aria-label={t('common.filters') + (count ? ' (' + count + ')' : '')} aria-expanded={filters} onClick={() => setFilters(!filters)}>
            <SlidersHorizontal aria-hidden="true" /><span>{t('common.filters')}</span>{count > 0 && <small aria-hidden="true">{count}</small>}
          </button>
          <CatalogActions key={userId} householdId={householdId} createTask={createTask} ready={ready}>
            <ViewSettings embedded reset={() => changeView(standardView)}>
              <label>{t('catalog.groupBy')}
                <select value={view.group} onChange={(event) => changeView({ ...view, group: event.target.value as CatalogView['group'] })}>
                  {groupKeys.map((key) => <option key={key} value={key}>{t('catalog.group.' + key)}</option>)}
                </select>
              </label>
              <label>{t('catalog.sortBy')}
                <select value={view.sort} onChange={(event) => changeView({ ...view, sort: event.target.value as CatalogView['sort'] })}>
                  {sortKeys.map((key) => <option key={key} value={key}>{t('catalog.sort.' + key)}</option>)}
                </select>
              </label>
              <label>{t('catalog.order')}
                <select value={view.direction} disabled={view.sort === 'default'} onChange={(event) => changeView({ ...view, direction: event.target.value as CatalogView['direction'] })}>
                  <option value="asc">{t('catalog.ascending')}</option>
                  <option value="desc">{t('catalog.descending')}</option>
                </select>
              </label>
              <label>{t('catalog.density')}
                <select value={view.density} onChange={(event) => changeView({ ...view, density: event.target.value as CatalogView['density'] })}>
                  <option value="standard">{t('catalog.standard')}</option>
                  <option value="compact">{t('catalog.compact')}</option>
                </select>
              </label>
            </ViewSettings>
          </CatalogActions>
        </div>
      </div>
      {path === '/zadania/bez-czasu' && <a className="nav-link" href="/zadania" aria-label={t('workload.clearMissing')}>{t('workload.missingOnly')} ×</a>}
      <div className="segments">
        {Object.entries({ all: 'common.all', todo: 'catalog.todo', onDemand: 'catalog.onDemand' }).map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {t(label)}
          </button>
        ))}
      </div>
      {!!count && (
        <div className="ref-links">
          {chips.map(({ field, label }) => (
            <button type="button" key={field} aria-label={t('common.removeFilter', { name: label })} onClick={() => setApplied((value) => ({
              ...value, [field]: field === 'archived' || field === 'quick' ? false : '',
            }))}>
              {label} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
      <section className={view.density === 'compact' ? 'card catalog-compact' : 'card'}>
      {!query.isSuccess && !editing ? (
        <QueryState failed={query.isError} retry={query.refetch} />
      ) : visible.length ? groups.map((group) => {
        const key = view.group + ':' + group.id
        const GroupIcon = view.group === 'status' ? statusIcons.get(group.id) ?? CircleHelp
          : group.id === 'interval' ? Repeat : Zap
        const hasEditor = group.rows.some((task) => task.id === editing?.id)
        const expanded = !collapsed.includes(key) || Boolean(search.trim()) || hasEditor
        return (
          <section key={key} className="catalog-group">
            {view.group !== 'none' && (
              <h2><button type="button" aria-expanded={expanded} disabled={hasEditor || Boolean(search.trim())}
                onClick={() => setCollapsed((keys) => keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key])}>
                <ChevronRight className="group-chevron" aria-hidden="true" />
                {view.group === 'room' || view.group === 'category' ? (
                  <RoomIcon decorative icon={view.group === 'room'
                    ? (roomByID.get(group.id) ?? group.rows[0].expand?.room)?.icon
                    : (categoryByID.get(group.id) ?? group.rows[0].expand?.category)?.icon} />
                ) : <GroupIcon aria-hidden="true" />}
                <span>{group.label}</span>
                <small>{group.rows.filter((task) => matchingIds.has(task.id)).length}</small>
              </button></h2>
            )}
            {expanded && <ul>
              {group.rows.map((task) => editing?.id === task.id ? (
            <li key={task.id} className="inline-task-editor">
              <TaskFormSheet
                inline householdId={householdId} task={editing} tasks={tasks.data ?? []}
                rooms={rooms.data ?? []} categories={categories.data ?? []}
                onClose={() => closeEditor(task.id)}
              />
            </li>
          ) : (
            <TaskRow
              key={task.id}
              task={task}
              hideRoom={view.group === 'room'}
              metadata={
                task.is_active
                  ? [
                      describeLastDone(task.statusInfo) || t('taskStatus.noHistory'),
                      task.cadence_type === 'interval'
                        ? task.statusInfo.nextDue
                          ? t('catalog.due', { date: displayDate(task.statusInfo.nextDue) })
                          : ''
                        : view.group === 'cadence' || view.group === 'status' && group.id === 'on_demand' ? '' : t('catalog.onDemand'),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : view.group === 'status' ? describeLastDone(task.statusInfo) || t('taskStatus.noHistory') : t('catalog.archived')
              }
            >
              <OverflowMenu label={t('catalog.moreFor', { name: task.name })} triggerId={'edit-task-' + task.id}>
                {(close) => (
                  <>
                    <button onClick={() => { close(); editTask(task) }}>{t('common.edit')}</button>
                    {task.is_active && !task.archived_at && <button type="button" onClick={() => {
                      close()
                      if (!canLeaveEditor()) return
                      setEditing(undefined)
                      setDelegating(task)
                    }}>{t('completion.forMember')}</button>}
                    {canRemind && task.is_active && !task.archived_at && <button type="button" onClick={() => {
                      close()
                      if (!canLeaveEditor()) return
                      setEditing(undefined)
                      setReminding(task)
                    }}>{t('reminders.dashboardSend')}</button>}
                    {task.cadence_type === 'on_demand' && task.is_active && (
                      <button disabled={update.isPending} onClick={() => { close(); mark(task) }}>
                        {task.needs_done ? t('catalog.clearMark') : t('catalog.flag')}
                      </button>
                    )}
                    <button disabled={toggle.isPending} onClick={() => {
                      close()
                      toggle.reset()
                      if (task.is_active) setAction(task)
                      else changeActive(task)
                    }}>{t(task.is_active ? 'catalog.archive' : 'catalog.restore')}</button>
                    <button type="button" onClick={() => { close(); setRemoving(task) }}>{t('catalogueDeletion.delete')}</button>
                  </>
                )}
              </OverflowMenu>
            </TaskRow>
          ))}
            </ul>}
          </section>
        )
      }) : (
        <div>
          <p>{tasks.data?.length ? t('completion.noMatchingTasks') : t('catalog.emptyTasks')}</p>
          {!tasks.data?.length && <button type="button" className="link" disabled={!ready} onClick={createTask}>{t('catalog.newTask')}</button>}
        </div>
      )}
      {delegating && <CompletionSheet householdId={householdId} forMember={{ task: delegating, actor: userId }} onClose={() => setDelegating(null)} />}
      {reminding && <ReminderComposer householdId={householdId} actor={userId} task={reminding} onClose={() => setReminding(null)} />}
      {removing && <CatalogueDelete resource="tasks" id={removing.id} name={removing.name} onClose={() => setRemoving(null)} />}
      {action && (
        <Dialog
          title={action.name}
          onClose={() => setAction(null)}
          pending={toggle.isPending || update.isPending}
        >
          <div className="sheet-body">
            <div className="sheet-actions">
              <button disabled={toggle.isPending} onClick={() => setAction(null)}>{t('common.cancel')}</button>
              <button className="danger" disabled={toggle.isPending} onClick={() => changeActive(action)}>{t('catalog.archive')}</button>
            </div>
            {toggle.isError && <p role="alert">{errorMessage(toggle.error, t('catalog.updateTaskFailed'))}</p>}
          </div>
        </Dialog>
      )}
      {editing === null && (
        <TaskFormSheet
          householdId={householdId}
          task={editing}
          tasks={tasks.data ?? []}
          rooms={rooms.data ?? []}
          categories={categories.data ?? []}
          onClose={() => setEditing(undefined)}
        />
      )}
      </section>
    </div>
  )
  return <FilterLayout panel={panel}>{content}</FilterLayout>
}
