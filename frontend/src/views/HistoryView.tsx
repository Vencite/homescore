import { CompletionSheet } from '../features/completions/CompletionSheet'
import { useMemo, useState } from 'react'
import { format, parseISO, subDays } from 'date-fns'
import { History, Trash2, X } from 'lucide-react'
import { useRooms, useTasks } from '../lib/tasks'
import {
  useDeleteTaskLog,
  useHouseholdMembers,
  useTaskLogs,
  type TaskLog,
} from '../lib/taskLogs'
import { UserAvatar } from '../components/UserAvatar'
import { getUserDisplayName } from '../lib/userDisplay'
import { useScores } from '../lib/weekScore'
import { errorMessage } from '../lib/api'

type HistoryViewProps = {
  householdId: string
  userId: string
  isDesktop: boolean
  onNavigate: (path: string) => void
}

type Filters = {
  user: string
  task: string
  room: string
  dateFrom: string
  dateTo: string
}

const emptyFilters: Filters = {
  user: '',
  task: '',
  room: '',
  dateFrom: '',
  dateTo: '',
}

export function HistoryView({ householdId, userId, isDesktop, onNavigate }: HistoryViewProps) {
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [editing, setEditing] = useState<TaskLog | null>(null)
  const [pendingDelete, setPendingDelete] = useState<TaskLog | null>(null)

  const today = useScores().data?.today
  const logsQuery = useTaskLogs(householdId, filters)
  const membersQuery = useHouseholdMembers(householdId)
  const tasksQuery = useTasks(householdId, true)
  const roomsQuery = useRooms(householdId)
  const deleteMutation = useDeleteTaskLog()

  const members = membersQuery.data ?? []
  const tasks = tasksQuery.data ?? []
  const rooms = roomsQuery.data ?? []
  const logs = logsQuery.data ?? []

  const hasFilters = useMemo(() => {
    return Boolean(filters.user || filters.task || filters.room || filters.dateFrom || filters.dateTo)
  }, [filters])

  const applyPreset = (days: number) => {
    if (!today) return
    setFilters((prev) => ({
      ...prev,
      dateFrom: format(subDays(parseISO(today), days), 'yyyy-MM-dd'),
      dateTo: today,
    }))
  }

  const clearFilters = () => setFilters(emptyFilters)

  const confirmDelete = async () => {
    if (!pendingDelete) return
    try {
      await deleteMutation.mutateAsync(pendingDelete.id)
      setPendingDelete(null)
    } catch {
      // The confirmation remains open so the user can retry.
    }
  }

  return (
    <div className="history-view">
      <div className="history-filters">
        <label className="filter-field">
          <span>Osoba</span>
          <select
            value={filters.user}
            onChange={(event) => setFilters((prev) => ({ ...prev, user: event.target.value }))}
          >
            <option value="">Wszyscy</option>
            {members.map((member) => {
              const label = getUserDisplayName(member.expand?.user, 'Domownik')
              return (
                <option key={member.id} value={member.user}>
                  {label}
                </option>
              )
            })}
          </select>
        </label>

        <label className="filter-field">
          <span>Zadanie</span>
          <select
            value={filters.task}
            onChange={(event) => setFilters((prev) => ({ ...prev, task: event.target.value }))}
          >
            <option value="">Wszystkie</option>
            {tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.name}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          <span>Pomieszczenie</span>
          <select
            value={filters.room}
            onChange={(event) => setFilters((prev) => ({ ...prev, room: event.target.value }))}
          >
            <option value="">Wszystkie</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </label>

        <label className="filter-field">
          <span>Od</span>
          <input
            type="date"
            value={filters.dateFrom}
            onChange={(event) => setFilters((prev) => ({ ...prev, dateFrom: event.target.value }))}
          />
        </label>

        <label className="filter-field">
          <span>Do</span>
          <input
            type="date"
            value={filters.dateTo}
            onChange={(event) => setFilters((prev) => ({ ...prev, dateTo: event.target.value }))}
          />
        </label>

        <div className="history-presets">
          <button className="preset-chip" type="button" disabled={!today} onClick={() => applyPreset(7)}>
            Ostatnie 7 dni
          </button>
          <button className="preset-chip" type="button" disabled={!today} onClick={() => applyPreset(30)}>
            Ostatnie 30 dni
          </button>
          {hasFilters ? (
            <button className="text-button" type="button" onClick={clearFilters}>
              Wyczyść filtry
            </button>
          ) : null}
        </div>
      </div>

      {logsQuery.isLoading ? (
        <p className="catalog-status">Ładowanie historii…</p>
      ) : logsQuery.isError ? (
        <p className="form-error">Nie udało się pobrać historii.</p>
      ) : logs.length === 0 ? (
        <article className="info-card history-empty">
          <History aria-hidden="true" />
          <h3>Nie ma jeszcze żadnych wykonanych zadań</h3>
          <p>Odhacz zadanie w widoku Dzisiaj, żeby pojawiło się w historii.</p>
          <button className="text-button" type="button" onClick={() => onNavigate('/')}>
            Wróć do Dzisiaj →
          </button>
        </article>
      ) : (
        <ul className="history-list" aria-label="Historia wykonań">
          {logs.map((log) => {
            const executorLabel = getUserDisplayName(log.expand?.user, 'Domownik')
            const roomName = log.expand?.task?.expand?.room?.name ?? null
            const categoryName = log.expand?.task?.expand?.category?.name ?? null
            const isOwn = log.user === userId

            return (
              <li key={log.id} className="history-entry">
                <div className="history-entry-with-avatar">
                  <UserAvatar user={log.expand?.user} fallbackLabel={executorLabel} />
                  <div className="history-entry-main">
                    <div className="history-entry-headline">
                      <h3>{log.task_name_snapshot}</h3>
                      <span className="points-pill">{log.points_snapshot} pkt</span>
                    </div>
                  <ul className="task-meta">
                    <li>{executorLabel}</li>
                    <li aria-hidden="true">·</li>
                    <li>{format(parseISO(log.completed_at), 'dd.MM.yyyy')}</li>
                    {roomName ? (
                      <>
                        <li aria-hidden="true">·</li>
                        <li>{roomName}</li>
                      </>
                    ) : null}
                    {categoryName ? (
                      <>
                        <li aria-hidden="true">·</li>
                        <li>{categoryName}</li>
                      </>
                    ) : null}
                  </ul>
                  {log.planned && <p className="history-note">Planowane</p>}
                  <p className="history-note">Tydzień od {format(parseISO(log.week_start), 'dd.MM.yyyy')}</p>
                  {log.note ? <p className="history-note">{log.note}</p> : null}
                  </div>
                </div>
                {isOwn ? (
                  <div className="history-entry-actions">
                    <button className="text-button" type="button" onClick={() => setEditing(log)}>Popraw</button>
                    <button
                      className="icon-button"
                      type="button"
                      aria-label="Usuń wpis z historii"
                      title="Usuń wpis"
                      onClick={() => {
                        deleteMutation.reset()
                        setPendingDelete(log)
                      }}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      {editing && <CompletionSheet householdId={householdId} entry={editing} onClose={() => setEditing(null)} />}
      {pendingDelete ? (
        <div className="sheet-overlay" role="dialog" aria-modal="true" onClick={() => setPendingDelete(null)}>
          <div
            className={`sheet-panel confirm-dialog ${isDesktop ? 'is-desktop' : ''}`}
            role="document"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="sheet-header">
              <div>
                <p className="section-label">Potwierdzenie</p>
                <h2>Usunąć wpis?</h2>
              </div>
              <button
                className="icon-button"
                type="button"
                aria-label="Zamknij"
                onClick={() => setPendingDelete(null)}
              >
                <X aria-hidden="true" />
              </button>
            </header>
            <div className="sheet-body">
              <p>
                Wpis <strong>{pendingDelete.task_name_snapshot}</strong> zostanie trwale usunięty
                z historii. Tego działania nie można cofnąć.
              </p>
              {deleteMutation.isError && <p className="form-error" role="alert">
                {errorMessage(deleteMutation.error, 'Nie udało się usunąć wykonania.')}
              </p>}
              <div className="sheet-actions">
                <button
                  className="text-button"
                  type="button"
                  onClick={() => setPendingDelete(null)}
                >
                  Anuluj
                </button>
                <button
                  className="primary-button danger"
                  type="button"
                  disabled={deleteMutation.isPending}
                  onClick={confirmDelete}
                >
                  {deleteMutation.isPending ? 'Usuwanie…' : 'Usuń wpis'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
