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

  if (done) {
    return (
      <>
        <button
          type="button"
          className={`primary-button today-done complete-done${variant === 'icon' ? ' widget-done' : ''}`}
          disabled={!onUndo}
          onClick={() => setConfirmOpen(true)}
          aria-label={onUndo ? `Cofnij wykonanie: ${task.name}` : `Wykonane przez domownika: ${task.name}`}
        >
          <BadgeCheck aria-hidden="true" size={iconSize} />
          {variant === 'full' ? <span>Gotowe</span> : null}
        </button>
        {confirmOpen && onUndo ? (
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
            <p>
              Zadanie <strong>{task.name}</strong> zostało dziś odznaczone. Cofnąć to wykonanie?
              Zniknie ono z historii.
            </p>
          </ConfirmDialog>
        ) : null}
      </>
    )
  }

  return (
    <button
      className={`primary-button today-done${variant === 'icon' ? ' widget-done' : ''}`}
      type="button"
      onClick={() => onDone(task)}
      disabled={pending}
      aria-label={`Odznacz: ${task.name}`}
    >
      <Check aria-hidden="true" size={iconSize} />
      {variant === 'full' ? <span>{pending ? 'Zapisywanie…' : 'Zrobione'}</span> : null}
    </button>
  )
}
