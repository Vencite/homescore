import type { ReactNode } from 'react'
import { RoomIcon } from './RoomIcon'
import type {
  GroupedTask,
  TaskRoomGroup as TaskRoomGroupData,
} from '../lib/taskGrouping'

interface TaskRoomGroupProps {
  group: TaskRoomGroupData
  renderTask: (task: GroupedTask) => ReactNode
}

export function TaskRoomGroup({ group, renderTask }: TaskRoomGroupProps) {
  return (
    <section className="task-room-group" aria-label={group.roomName}>
      <header className="task-room-head">
        <RoomIcon icon={group.roomIcon} label={group.roomName} />
        <h2>{group.roomName}</h2>
      </header>

      <div className="task-subgroup">
        <h3>Do zrobienia</h3>
        {group.todo.length ? (
          <ul className="task-list">{group.todo.map(renderTask)}</ul>
        ) : (
          <p className="catalog-status">Nic do zrobienia.</p>
        )}
      </div>

      <div className="task-subgroup">
        <h3>Zrobione</h3>
        {group.done.length ? (
          <ul className="task-list">{group.done.map(renderTask)}</ul>
        ) : (
          <p className="catalog-status">Jeszcze nic dziś nie odznaczono.</p>
        )}
      </div>
    </section>
  )
}
