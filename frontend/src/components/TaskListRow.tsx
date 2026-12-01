import type { ReactNode } from 'react'
import { CompleteButton } from './CompleteButton'
import { RoomIcon } from './RoomIcon'
import { formatPoints } from '../lib/weekScore'
import type { Task } from '../lib/tasks'

interface TaskListRowProps {
  task: Task
  done: boolean
  pending: boolean
  undoPending: boolean
  onDone: (task: Task) => void
  onUndo?: (task: Task) => void
  meta: ReactNode
}

export function TaskListRow({
  task,
  done,
  pending,
  undoPending,
  onDone,
  onUndo,
  meta,
}: TaskListRowProps) {
  const room = task.expand?.room

  return (
    <li className="task-item task-item-with-icon">
      <RoomIcon icon={room?.icon} label={room?.name} />
      <div className="task-main">
        <div className="task-headline">
          <h3>{task.name}</h3>
          <span className="points-pill">{formatPoints(task.points)} pkt</span>
        </div>
        {meta}
      </div>
      <CompleteButton
        task={task}
        done={done}
        pending={pending}
        undoPending={undoPending}
        onDone={onDone}
        onUndo={onUndo}
      />
    </li>
  )
}
