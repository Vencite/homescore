import { cloneElement, useId, useState, type ReactElement, type FormEvent, type ChangeEvent } from 'react'

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
type ControlProps = {
  onChange?: (event: ChangeEvent<Control>) => void
  onInvalid?: (event: FormEvent<Control>) => void
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

export function Field({ label, children }: { label: string; children: ReactElement<ControlProps> }) {
  const [message, setMessage] = useState('')
  const id = useId()
  return (
    <label className="field">
      {label}
      {cloneElement(children, {
        'aria-invalid': Boolean(message),
        'aria-describedby': message ? id : undefined,
        onInvalid: (event) => {
          setMessage(event.currentTarget.validationMessage)
          const details = event.currentTarget.closest('details')
          if (details) details.open = true
        },
        onChange: (event) => {
          setMessage('')
          children.props.onChange?.(event)
        },
      })}
      {message && (
        <span className="field-error" id={id}>
          {message}
        </span>
      )}
    </label>
  )
}
