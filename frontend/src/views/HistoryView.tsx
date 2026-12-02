import { useState } from 'react'
import { SlidersHorizontal, Trash2 } from 'lucide-react'
import { ActivityRow, QueryState } from '../components/ui/JournalRows'
import { Dialog } from '../components/ui/Dialog'
import { CompletionSheet } from '../features/completions/CompletionSheet'
import { monday, range, relativeDay } from '../lib/calendar'
import { errorMessage } from '../lib/api'
import { useHouseholdMembers, useTaskLogs, useDeleteTaskLog, type TaskLog } from '../lib/taskLogs'
import { useScores, formatPoints } from '../lib/weekScore'
import { getUserDisplayName } from '../lib/userDisplay'

export function HistoryView({ householdId, userId }: { householdId: string; userId: string }) {
  const [user, setUser] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [room, setRoom] = useState('')
  const [category, setCategory] = useState('')
  const [editing, setEditing] = useState<TaskLog | null>(null)
  const [removing, setRemoving] = useState<TaskLog | null>(null)
  const remove = useDeleteTaskLog()
  const members = useHouseholdMembers(householdId)
  const query = useTaskLogs(householdId)
  const today = useScores().data?.today
  const logs = query.data ?? []
  const groups = new Map<string, TaskLog[]>()
  const roomNames = new Map<string, string>()
  const categoryNames = new Map<string, string>()
  for (const log of logs) {
    const ref = log.expand?.task?.expand
    if (ref?.room) roomNames.set(ref.room.id, ref.room.name)
    if (ref?.category) categoryNames.set(ref.category.id, ref.category.name)
    if (
      (user && log.user !== user) ||
      (room && ref?.room?.id !== room) ||
      (category && ref?.category?.id !== category) ||
      (from && log.completed_at < from) ||
      (to && log.completed_at > to) ||
      !log.task_name_snapshot.toLocaleLowerCase('pl').includes(search.trim().toLocaleLowerCase('pl'))
    )
      continue
    const key = log.planned ? 'Planowane' : log.completed_at
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(log)
  }
  function clear() {
    setUser('')
    setSearch('')
    setFrom('')
    setTo('')
    setRoom('')
    setCategory('')
  }
  const count = [room, category, from, to].filter(Boolean).length
  return (
    <div className="card">
      <div className="toolbar">
        <input
          aria-label="Szukaj w historii"
          type="search"
          placeholder="Szukaj w historii…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button onClick={() => setFilters(true)}>
          <SlidersHorizontal /> Filtry{count ? ' (' + count + ')' : ''}
        </button>
      </div>
      <div className="segments">
        <button aria-pressed={!user} onClick={() => setUser('')}>
          Wszyscy
        </button>
        {members.data?.map((m) => (
          <button key={m.user} aria-pressed={user === m.user} onClick={() => setUser(m.user)}>
            {m.user === userId ? 'Ja' : getUserDisplayName(m.expand?.user, 'Domownik')}
          </button>
        ))}
      </div>
      {!query.isSuccess ? (
        <QueryState failed={query.isError} retry={query.refetch} />
      ) : groups.size === 0 ? (
        <p>
          {logs.length ? (
            <>
              Brak pasujących wykonań. <button onClick={clear}>Wyczyść filtry</button>
            </>
          ) : (
            'Historia jest pusta. Dodaj pierwsze wykonanie.'
          )}
        </p>
      ) : (
        [...groups.keys()]
          .sort((a, b) => (a === 'Planowane' ? 1 : b === 'Planowane' ? -1 : b.localeCompare(a)))
          .map((key) => (
            <section key={key}>
              <h2>{key === 'Planowane' ? key : relativeDay(key, today)}</h2>
              <ul>
                {groups.get(key)!.map((log) => (
                  <ActivityRow
                    key={log.id}
                    log={log}
                    today={today}
                    action={
                      log.user === userId && (
                        <button
                          className="icon-button delete-entry"
                          aria-label={'Usuń: ' + log.task_name_snapshot}
                          onClick={() => {
                            remove.reset()
                            setRemoving(log)
                          }}
                        >
                          <Trash2 />
                        </button>
                      )
                    }
                  >
                    {log.week_start !== monday(log.completed_at) && (
                      <p>Tydzień rozliczeniowy {range(log.week_start)}</p>
                    )}
                    <details className="entry-details">
                      <summary>{log.user === userId ? 'Więcej' : 'Szczegóły'}</summary>
                      <p>Tydzień rozliczeniowy {range(log.week_start)}</p>
                      {log.note && <p>{log.note}</p>}
                      {log.expand?.task?.expand?.category && <p>{log.expand.task.expand.category.name}</p>}
                      {log.user === userId && (
                        <div>
                          <button onClick={() => setEditing(log)}>Popraw</button>{' '}
                        </div>
                      )}
                    </details>
                  </ActivityRow>
                ))}
              </ul>
            </section>
          ))
      )}
      {filters && (
        <Dialog title="Filtry historii" onClose={() => setFilters(false)}>
          <div className="sheet-body">
            <label>
              Od
              <input type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              Do
              <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            <label>
              Pomieszczenie
              <select value={room} onChange={(e) => setRoom(e.target.value)}>
                <option value="">Wszystkie</option>
                {[...roomNames].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kategoria
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Wszystkie</option>
                {[...categoryNames].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <div className="sheet-actions">
              <button onClick={clear}>Wyczyść</button>
              <button onClick={() => setFilters(false)}>Pokaż historię</button>
            </div>
          </div>
        </Dialog>
      )}
      {editing && (
        <CompletionSheet householdId={householdId} entry={editing} onClose={() => setEditing(null)} />
      )}
      {removing && (
        <Dialog title="Usunąć wykonanie?" pending={remove.isPending} onClose={() => setRemoving(null)}>
          <div className="sheet-body">
            <p>
              {removing.task_name_snapshot} · {removing.completed_at} ·{' '}
              {formatPoints(removing.points_snapshot)} pkt
            </p>
            {remove.isError && (
              <p role="alert">{errorMessage(remove.error, 'Nie udało się usunąć wpisu.')}</p>
            )}
            <div className="sheet-actions">
              <button disabled={remove.isPending} onClick={() => setRemoving(null)}>
                Anuluj
              </button>
              <button
                className="danger"
                disabled={remove.isPending}
                onClick={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
              >
                Usuń wykonanie
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  )
}
