import { useState } from 'react'
import { WidgetTaskRow } from '../components/dashboard/WidgetTaskRow'
import { RecentActivityWidget } from '../components/dashboard/RecentActivityWidget'
import { useRecommendations, type TimeLimit } from '../lib/recommendations'
import { getUserDisplayName } from '../lib/userDisplay'
import { getTodayLogId } from '../lib/taskStatus'
import { useRooms, useTasks, useUpdateTask, type Task } from '../lib/tasks'
import { useHouseholdMembers, useTaskLogs } from '../lib/taskLogs'
import { matchesTask } from '../lib/taskSearch'
import { useCompleteTask } from '../lib/useCompleteTask'
import { useScores, formatPoints } from '../lib/weekScore'
import { errorMessage } from '../lib/api'

export function DashboardView({ householdId, initialRoom, browse, onNavigate }: {
  householdId: string
  initialRoom: string
  browse: boolean
  onNavigate: (path: string) => void
}) {
  const [query, setQuery] = useState('')
  const [room, setRoom] = useState(initialRoom)
  const [minutes, setMinutes] = useState<TimeLimit>('')
  const tasks = useTasks(householdId)
  const rooms = useRooms(householdId)
  const logs = useTaskLogs(householdId).data ?? []
  const members = useHouseholdMembers(householdId)
  const scores = useScores()
  const suggestions = useRecommendations(minutes)
  const update = useUpdateTask(householdId)
  const complete = useCompleteTask()

  const searchActive = browse || Boolean(query.trim() || room)
  const matches = (tasks.data ?? []).filter((task) => (!room || task.room === room) && matchesTask(task, query))
  const rowActions = {
    logs,
    pendingId: complete.pendingId,
    undoPendingId: complete.undoPendingId,
    onComplete: (task: Task) => { void complete.complete(task) },
    onUndo: (task: Task) => {
      const id = getTodayLogId(task.id, logs)
      if (id) void complete.undo(id, task.name)
    },
    onToggleNeed: (task: Task) => update.mutate({ taskId: task.id, patch: { needs_done: !task.needs_done } }),
    updatingNeed: update.isPending,
  }

  return (
    <div className="dashboard-view">
      {complete.successMsg && <p className="success-toast" role="status">{complete.successMsg}</p>}
      {complete.errorMsg && <p className="form-error" role="alert">{complete.errorMsg}</p>}
      {update.isError && <p className="form-error" role="alert">{errorMessage(update.error, 'Nie udało się zmienić oznaczenia.')}</p>}

      <section className="dashboard-widget" aria-label="Wyszukiwarka obowiązków">
        <label className="field">Szukaj zadania
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label className="field">Pomieszczenie
          <select value={room} onChange={(event) => setRoom(event.target.value)}>
            <option value="">Wszystkie</option>
            {rooms.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        {tasks.isError || rooms.isError ? <p role="alert">Nie udało się pobrać katalogu.</p> : searchActive && (
          matches.length ? <ul className="widget-list">{matches.map((task) =>
            <WidgetTaskRow key={task.id} task={task} {...rowActions} />,
          )}</ul> : <p>{tasks.isLoading ? 'Ładowanie…' : 'Brak pasujących zadań.'}</p>
        )}
      </section>

      <section className="dashboard-widget">
        <h2>Co zrobić teraz?</h2>
        <label className="field">Dostępny czas
          <select value={minutes} onChange={(event) => setMinutes(event.target.value as TimeLimit)}>
            <option value="">Bez limitu</option>
            <option value="5">Do 5 minut</option>
            <option value="15">Do 15 minut</option>
            <option value="30">Do 30 minut</option>
          </select>
        </label>
        {suggestions.isError ? <p role="alert">Nie udało się pobrać sugestii.</p> : suggestions.data?.length ? (
          <ul className="widget-list">{suggestions.data.slice(0, 5).map(({ task, reasons }) => (
            <WidgetTaskRow key={task.id} task={task}
              reason={reasons[0]} {...rowActions} />
          ))}</ul>
        ) : <p>{suggestions.isLoading ? 'Ładowanie…' : 'Brak sugestii.'}</p>}
      </section>

      <section className="dashboard-widget">
        <h2>Bieżący tydzień</h2>
        {scores.isError || members.isError ? <p role="alert">Nie udało się pobrać wyników.</p> : (
          <ul className="widget-list">{members.data?.map(({ user, expand }) => {
            const score = scores.data?.members[user]
            return <li key={user}>{getUserDisplayName(expand?.user, 'Domownik')} · {formatPoints(score?.points ?? 0)} pkt
              {' · '}{formatPoints(score?.goalPoints ?? 0)} / {scores.data?.target ?? 20} do celu</li>
          })}</ul>
        )}
        <button type="button" className="text-button" onClick={() => onNavigate('/tydzien')}>Otwórz tydzień</button>
      </section>

      <RecentActivityWidget logs={logs} onMore={() => onNavigate('/historia')} />
    </div>
  )
}
