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
  const [search, setSearch] = useState('')
  const [room, setRoom] = useState(
    path.startsWith('/pomieszczenia/') ? path.slice('/pomieszczenia/'.length) : '',
  )
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState(path === '/zalegle' ? 'due' : '')
  const [quick, setQuick] = useState(path === '/szybkie' || path === '/szybkie-punkty')
  const [type, setType] = useState('')
  const [tab, setTab] = useState(path === '/dzisiaj' || path === '/zalegle' ? 'Do zrobienia' : 'Wszystkie')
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
    tab === 'Do zrobienia'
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
      (tab !== 'Na żądanie' || task.cadence_type === 'on_demand') &&
      matchesTask(task, search),
  )
  const query = tab === 'Do zrobienia' ? ranked : tasks
  return (
    <section className="card">
      <div className="toolbar">
        <input
          aria-label="Szukaj zadania"
          placeholder="Szukaj zadania…"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button onClick={() => setFilters(true)}>
          <SlidersHorizontal /> Filtry{count ? ' (' + count + ')' : ''}
        </button>
        <button
          onClick={() => setEditing(null)}
          disabled={!tasks.isSuccess || !rooms.isSuccess || !categories.isSuccess}
        >
          <Plus /> Nowe zadanie
        </button>
      </div>
      <div className="segments">
        {['Wszystkie', 'Do zrobienia', 'Na żądanie'].map((label) => (
          <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>
            {label}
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
                      describeLastDone(task.statusInfo) || 'Brak historii',
                      task.cadence_type === 'interval'
                        ? task.statusInfo.nextDue
                          ? 'Termin ' + task.statusInfo.nextDue
                          : ''
                        : 'Na żądanie',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Zarchiwizowane'
              }
            >
              <button
                className="icon-button"
                aria-label={'Więcej: ' + task.name}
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
        <p>{tasks.data?.length ? 'Brak pasujących zadań.' : 'Katalog jest pusty.'}</p>
      )}
      {filters && (
        <Dialog title="Filtry zadań" onClose={() => setFilters(false)}>
          <div className="sheet-body">
            <label>
              Pomieszczenie
              <select value={room} onChange={(e) => setRoom(e.target.value)}>
                <option value="">Wszystkie</option>
                {rooms.data?.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kategoria
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Wszystkie</option>
                {categories.data?.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {Object.entries({
                  '': 'Wszystkie',
                  due: 'Do wykonania',
                  needed: 'Oznaczone',
                  no_history: 'Brak historii',
                  ok: 'Przed terminem',
                  on_demand: 'Według potrzeby',
                }).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Typ
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Wszystkie</option>
                <option value="interval">Cykliczne</option>
                <option value="on_demand">Na żądanie</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={quick} onChange={(e) => setQuick(e.target.checked)} /> Do 5
              minut
            </label>
            <label>
              <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />{' '}
              Pokaż zarchiwizowane
            </label>
            <div className="sheet-actions">
              <button onClick={clear}>Wyczyść</button>
              <button className="primary-button" onClick={() => setFilters(false)}>
                Pokaż zadania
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
              {describeLastDone(action.statusInfo) || 'Brak historii'}
              {action.statusInfo.nextDue && ' · Termin ' + action.statusInfo.nextDue}
            </p>
            <button
              onClick={() => {
                setEditing(action)
                setAction(null)
              }}
            >
              Edytuj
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
                {action.needs_done ? 'Usuń oznaczenie' : 'Oznacz do wykonania'}
              </button>
            )}
            <button
              disabled={toggle.isPending}
              onClick={() =>
                toggle.mutate(
                  { taskId: action.id, active: !action.is_active },
                  {
                    onSuccess: () => {
                      setMessage((action.is_active ? 'Zarchiwizowano: ' : 'Przywrócono: ') + action.name)
                      setAction(null)
                    },
                  },
                )
              }
            >
              {action.is_active ? 'Archiwizuj' : 'Przywróć'}
            </button>
            {(toggle.isError || update.isError) && (
              <p role="alert">
                {errorMessage(toggle.error || update.error, 'Nie udało się zmienić zadania.')}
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
