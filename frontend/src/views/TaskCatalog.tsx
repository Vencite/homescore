import { useState } from 'react'
import { errorMessage } from '../lib/api'
import { matchesTask } from '../lib/taskSearch'
import { describeLastDone } from '../lib/taskStatus'
import { useCategories, useRooms, useTasks, useToggleTaskActive, type Task } from '../lib/tasks'
import { formatPoints } from '../lib/weekScore'
import { TaskFormSheet } from './TaskFormSheet'

export function TaskCatalog({ householdId }: { householdId: string }) {
  const [search, setSearch] = useState('')
  const [room, setRoom] = useState('')
  const [archived, setArchived] = useState(false)
  const [editing, setEditing] = useState<Task | null | undefined>(undefined)
  const tasks = useTasks(householdId, true)
  const rooms = useRooms(householdId)
  const categories = useCategories(householdId)
  const toggle = useToggleTaskActive(householdId)
  const list = (tasks.data ?? []).filter((task) =>
    (task.is_active || archived) && (!room || task.room === room) && matchesTask(task, search),
  )

  return (
    <section className="task-catalog" aria-label="Katalog zadań">
      <div className="catalog-toolbar">
        <label className="field">Szukaj zadania<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <button className="primary-button" type="button" onClick={() => setEditing(null)}
          disabled={!tasks.isSuccess || !rooms.isSuccess || !categories.isSuccess}>Dodaj zadanie</button>
      </div>
      <div className="completion-actions">
        <label className="field">Pomieszczenie
          <select value={room} onChange={(event) => setRoom(event.target.value)}>
            <option value="">Wszystkie</option>
            {rooms.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label><input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} /> Pokaż zarchiwizowane</label>
      </div>
      {(tasks.isError || rooms.isError || categories.isError) && <p className="form-error" role="alert">Nie udało się wczytać katalogu.</p>}
      {toggle.isError && <p className="form-error" role="alert">{errorMessage(toggle.error, 'Nie udało się zmienić zadania.')}</p>}
      {tasks.isSuccess && !list.length && <p>Brak pasujących zadań.</p>}
      <ul className="task-list">
        {list.map((task) => (
          <li key={task.id} className="task-item">
            <div className="task-main">
              <h3>{task.name}</h3>
              <p>{formatPoints(task.points)} pkt · {task.expand?.category?.name}
                {task.expand?.room && ` · ${task.expand.room.name}`}
                {task.cadence_type === 'interval' ? ` · co ${task.interval_days} dni` : ' · według potrzeby'}
              </p>
              <p className="task-meta">{task.is_active ? task.statusInfo.label : 'Zarchiwizowane'}
                {describeLastDone(task.statusInfo) && ` · ${describeLastDone(task.statusInfo)}`}
              </p>
            </div>
            <div className="completion-actions">
              <button type="button" className="text-button" onClick={() => setEditing(task)}>Edytuj</button>
              <button type="button" className="text-button" disabled={toggle.isPending}
                onClick={() => toggle.mutate({ taskId: task.id, active: !task.is_active })}>
                {task.is_active ? 'Archiwizuj' : 'Przywróć'}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {editing !== undefined && <TaskFormSheet householdId={householdId} task={editing}
        tasks={tasks.data ?? []} rooms={rooms.data ?? []} categories={categories.data ?? []}
        onClose={() => setEditing(undefined)} />}
    </section>
  )
}
