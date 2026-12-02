import { categoryName } from '../lib/tasks'
import { displayDate } from '../lib/calendar'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Plus, SlidersHorizontal, MoreHorizontal } from 'lucide-react'
import { errorMessage } from '../lib/api'
import { matchesTask } from '../lib/taskSearch'
import { describeLastDone } from '../lib/taskStatus'
import { useRecommendations } from '../lib/recommendations'
import {
  useCategories,
  useRooms,
  useTasks,
  useToggleTaskActive,
  useUpdateTask,
  type Task,
} from '../lib/tasks'
import { TaskFormSheet } from './TaskFormSheet'
import { TaskRow, QueryState } from '../components/ui/JournalRows'
import { Dialog } from '../components/ui/Dialog'

export function TaskCatalog({ householdId, path }: { householdId: string; path: string }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [room, setRoom] = useState(
    path.startsWith('/pomieszczenia/') ? path.slice('/pomieszczenia/'.length) : '',
  )
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState(path === '/zalegle' ? 'due' : '')
  const [quick, setQuick] = useState(path === '/szybkie' || path === '/szybkie-punkty')
  const [type, setType] = useState('')
  const [tab, setTab] = useState(path === '/dzisiaj' || path === '/zalegle' ? 'todo' : 'all')
  const [archived, setArchived] = useState(false)
  const [filters, setFilters] = useState(false)
  const [action, setAction] = useState<Task | null>(null)
  const [editing, setEditing] = useState<Task | null | undefined>()
  const [message, setMessage] = useState('')
  const tasks = useTasks(householdId, true)
  const ranked = useRecommendations('')
  const rooms = useRooms(householdId)
  const categories = useCategories(householdId)
  const toggle = useToggleTaskActive(householdId)
  const update = useUpdateTask(householdId)
  const count = [room, category, status, type, archived, quick].filter(Boolean).length
  function clear() {
    setRoom('')
    setCategory('')
    setStatus('')
    setType('')
    setArchived(false)
    setQuick(false)
  }
  const source =
    tab === 'todo'
      ? ranked.data?.map((item) => item.task)
      : tasks.data?.slice().sort((a, b) => a.name.localeCompare(b.name, 'pl') || a.id.localeCompare(b.id))
  const list = source?.filter(
    (task) =>
      (task.is_active || archived) &&
      (!room || task.room === room) &&
      (!category || task.category === category) &&
      (!status || task.statusInfo.status === status) &&
      (!type || task.cadence_type === type) &&
      (!quick || (task.estimated_minutes > 0 && task.estimated_minutes <= 5)) &&
      (tab !== 'onDemand' || task.cadence_type === 'on_demand') &&
      matchesTask(task, search),
  )
  const query = tab === 'todo' ? ranked : tasks
  return (
    <section className="card">
      <div className="toolbar">
        <input
          aria-label={t('completion.searchTask')}
          placeholder={t('dashboard.search')}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button onClick={() => setFilters(true)}>
          <SlidersHorizontal /> {' ' + t('common.filters')}{count ? ' (' + count + ')' : ''}
        </button>
        <button
          onClick={() => setEditing(null)}
          disabled={!tasks.isSuccess || !rooms.isSuccess || !categories.isSuccess}
        >
          <Plus /> {' ' + t('catalog.newTask')}
        </button>
      </div>
      <div className="segments">
        {Object.entries({ all: 'common.all', todo: 'catalog.todo', onDemand: 'catalog.onDemand' }).map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {t(label)}
          </button>
        ))}
      </div>
      {message && <p role="status">{message}</p>}
      {!query.isSuccess ? (
        <QueryState failed={query.isError} retry={query.refetch} />
      ) : list?.length ? (
        <ul>
          {list.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              metadata={
                task.is_active
                  ? [
                      describeLastDone(task.statusInfo) || t('taskStatus.noHistory'),
                      task.cadence_type === 'interval'
                        ? task.statusInfo.nextDue
                          ? t('catalog.due', { date: displayDate(task.statusInfo.nextDue) })
                          : ''
                        : t('catalog.onDemand'),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : t('catalog.archived')
              }
            >
              <button
                className="icon-button"
                aria-label={t('catalog.moreFor', { name: task.name })}
                onClick={() => {
                  toggle.reset()
                  update.reset()
                  setAction(task)
                }}
              >
                <MoreHorizontal />
              </button>
            </TaskRow>
          ))}
        </ul>
      ) : (
        <p>{tasks.data?.length ? t('completion.noMatchingTasks') : t('catalog.emptyTasks')}</p>
      )}
      {filters && (
        <Dialog title={t('catalog.taskFilters')} onClose={() => setFilters(false)}>
          <div className="sheet-body">
            <label>
              {t('common.room')}
              <select value={room} onChange={(e) => setRoom(e.target.value)}>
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
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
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
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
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
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">{t('common.all')}</option>
                <option value="interval">{t('catalog.recurring')}</option>
                <option value="on_demand">{t('catalog.onDemand')}</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={quick} onChange={(e) => setQuick(e.target.checked)} /> {' ' + t('catalog.underFive')}
            </label>
            <label>
              <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />{' '}
              {t('catalog.showArchived')}
            </label>
            <div className="sheet-actions">
              <button onClick={clear}>{t('common.clear')}</button>
              <button className="primary-button" onClick={() => setFilters(false)}>
                {t('catalog.showTasks')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {action && (
        <Dialog
          title={action.name}
          onClose={() => setAction(null)}
          pending={toggle.isPending || update.isPending}
        >
          <div className="sheet-body">
            <p>
              {describeLastDone(action.statusInfo) || t('taskStatus.noHistory')}
              {action.statusInfo.nextDue && t('catalog.dueDate', { date: displayDate(action.statusInfo.nextDue) })}
            </p>
            <button
              onClick={() => {
                setEditing(action)
                setAction(null)
              }}
            >
              {t('common.edit')}
            </button>
            {action.cadence_type === 'on_demand' && action.is_active && (
              <button
                disabled={update.isPending}
                onClick={() =>
                  update.mutate(
                    { taskId: action.id, patch: { needs_done: !action.needs_done } },
                    { onSuccess: () => setAction(null) },
                  )
                }
              >
                {action.needs_done ? t('catalog.clearMark') : t('catalog.flag')}
              </button>
            )}
            <button
              disabled={toggle.isPending}
              onClick={() =>
                toggle.mutate(
                  { taskId: action.id, active: !action.is_active },
                  {
                    onSuccess: () => {
                      setMessage(t(action.is_active ? 'catalog.archiveNotice' : 'catalog.restored', { name: action.name }))
                      setAction(null)
                    },
                  },
                )
              }
            >
              {action.is_active ? t('catalog.archive') : t('catalog.restore')}
            </button>
            {(toggle.isError || update.isError) && (
              <p role="alert">
                {errorMessage(toggle.error || update.error, t('catalog.updateTaskFailed'))}
              </p>
            )}
          </div>
        </Dialog>
      )}
      {editing !== undefined && (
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
  )
}
