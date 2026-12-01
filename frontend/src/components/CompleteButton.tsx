import { useState } from 'react'
import { Check, BadgeCheck } from 'lucide-react'
import { ConfirmDialog } from './ConfirmDialog'
import type { Task } from '../lib/tasks'

interface CompleteButtonProps {
  task: Task
  done: boolean
  pending?: boolean
  undoPending?: boolean
  onDone: (task: Task) => void
  onUndo?: (task: Task) => void
  variant?: 'full' | 'icon'
}

export function CompleteButton({
  task,
  done,
  pending,
  undoPending,
  onDone,
  onUndo,
  variant = 'full',
}: CompleteButtonProps) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const iconSize = variant === 'icon' ? 16 : undefined

  return (
    <div className="completion-actions">
      <button
        className={`primary-button today-done${variant === 'icon' ? ' widget-done' : ''}`}
        type="button"
        onClick={() => onDone(task)}
        disabled={pending}
        aria-label={`Dodaj wykonanie: ${task.name}`}
      >
        <Check aria-hidden="true" size={iconSize} />
        {variant === 'full' && <span>{pending ? 'Zapisywanie…' : 'Dodaj'}</span>}
      </button>
      {done && onUndo && (
        <button
          className="text-button"
          type="button"
          onClick={() => setConfirmOpen(true)}
          aria-label={`Cofnij wykonanie: ${task.name}`}
        >
          <BadgeCheck aria-hidden="true" size={iconSize} />
        </button>
      )}
      {confirmOpen && onUndo && (
        <ConfirmDialog
          title="Cofnąć wykonanie?"
          confirmLabel="Cofnij wykonanie"
          danger
          pending={undoPending}
          onConfirm={() => {
            setConfirmOpen(false)
            onUndo(task)
          }}
          onCancel={() => setConfirmOpen(false)}
        >
          <p>Ostatnie własne wykonanie zadania <strong>{task.name}</strong> zniknie z historii.</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
