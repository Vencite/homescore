import { useId, useRef, type ReactNode } from 'react'

export function AnchoredPopover({ trigger, label, iconOnly, triggerId, buttonClassName, align, children }: {
  trigger: ReactNode
  label: string
  iconOnly?: boolean
  triggerId?: string
  buttonClassName?: string
  align?: 'start'
  children: (close: () => void) => ReactNode
}) {
  const id = useId()
  const buttonId = triggerId ?? id + '-trigger'
  const ref = useRef<HTMLDivElement>(null)
  function close() {
    const popover = document.getElementById(id)
    if (popover?.matches(':popover-open')) popover.hidePopover()
    document.getElementById(buttonId)?.focus({ preventScroll: true })
  }
  return (
    <div className="popover-anchor">
      <button id={buttonId} type="button" className={buttonClassName ?? (iconOnly ? 'icon-button' : undefined)}
        popoverTarget={id} aria-label={label} title={iconOnly ? label : undefined} onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          if (align === 'start') {
            ref.current?.style.setProperty('--anchor-left', Math.min(box.left, Math.max(8, window.innerWidth - 296)) + 'px')
          }
          ref.current?.style.setProperty('--anchor-right', align === 'start' ? 'auto' : Math.max(8, window.innerWidth - box.right) + 'px')
          ref.current?.style.setProperty('--anchor-top', Math.min(window.innerHeight - 8, box.bottom + 4) + 'px')
          ref.current?.style.setProperty('--anchor-bottom', Math.max(8, window.innerHeight - box.top + 4) + 'px')
          ref.current?.classList.toggle('popover-above', box.bottom > window.innerHeight * 0.6)
        }}>{trigger}</button>
      <div id={id} popover="auto" ref={ref} className="anchored-popover" aria-label={label} role="group">
        {children(close)}
      </div>
    </div>
  )
}
