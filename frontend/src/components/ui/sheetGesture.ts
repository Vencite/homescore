const interactive = 'button, a, input, textarea, select, label, summary, [contenteditable], [role="button"], [data-sheet-no-swipe]'
const slop = 8

export function shouldDismissSheet(distance: number, height: number, velocity: number) {
  return distance >= Math.min(120, height * 0.25) || (distance >= 24 && velocity >= 0.6)
}

type Drag = {
  source: 'handle' | 'body'
  id: number
  x: number
  y: number
  height: number
  captured: boolean
  samples: { y: number; time: number }[]
  handle?: HTMLElement
}

export function listenForSheetSwipe(dialog: HTMLDialogElement, enabled: () => boolean, dismiss: () => void) {
  let drag: Drag | undefined
  function reset() {
    const current = drag
    drag = undefined
    if (dialog.hasAttribute('data-dragging') && !dialog.hasAttribute('data-closing')) dialog.dataset.returning = ''
    delete dialog.dataset.dragging
    if (current?.handle?.hasPointerCapture(current.id)) current.handle.releasePointerCapture(current.id)
    dialog.style.removeProperty('--sheet-offset')
    dialog.style.removeProperty('--sheet-backdrop-opacity')
  }

  function start(source: Drag['source'], id: number, x: number, y: number, time: number, handle?: HTMLElement) {
    if (drag || !enabled() || dialog.hasAttribute('data-closing') || !dialog.matches(':modal')) return
    const viewport = window.visualViewport
    const left = viewport?.offsetLeft ?? 0
    const width = viewport?.width ?? window.innerWidth
    if (x - left < 20 || left + width - x < 20) return
    drag = { source, id, x, y, handle, height: dialog.getBoundingClientRect().height,
      captured: false, samples: [{ y, time }] }
    handle?.setPointerCapture(id)
  }

  function move(x: number, y: number, time: number, event: Event) {
    if (!drag) return
    const down = y - drag.y
    if (!drag.captured) {
      const sideways = Math.abs(x - drag.x)
      if (Math.max(Math.abs(down), sideways) < slop) return
      if (down <= sideways || (drag.source === 'body' && !event.cancelable)) {
        reset()
        return
      }
      drag.captured = true
      delete dialog.dataset.returning
      dialog.dataset.dragging = ''
    }
    if (drag.source === 'body') {
      if (!event.cancelable) {
        reset()
        return
      }
      event.preventDefault()
    }
    const distance = Math.max(0, down)
    dialog.style.setProperty('--sheet-offset', '0 ' + distance + 'px')
    dialog.style.setProperty('--sheet-backdrop-opacity', String(Math.max(0, 1 - distance / drag.height)))
    drag.samples = drag.samples.filter(sample => time - sample.time <= 100)
    drag.samples.push({ y, time })
  }

  function finish(y: number, time: number) {
    if (!drag) return
    const sample = drag.samples.find(point => time > point.time && time - point.time <= 100)
    const velocity = sample ? (y - sample.y) / (time - sample.time) : 0
    if (drag.captured && shouldDismissSheet(y - drag.y, drag.height, velocity)) dismiss()
    reset()
  }

  function targetOf(event: Event) {
    const target = event.target
    return target instanceof Element && target.closest('dialog') === dialog && !target.closest(interactive)
      ? target : null
  }

  const listeners = new AbortController()
  const { signal } = listeners
  dialog.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return
    const handle = targetOf(event)?.closest<HTMLElement>('.sheet-header')
    if (handle) start('handle', event.pointerId, event.clientX, event.clientY, event.timeStamp, handle)
  }, { signal })
  dialog.addEventListener('pointermove', event => {
    if (drag?.source === 'handle' && drag.id === event.pointerId) move(event.clientX, event.clientY, event.timeStamp, event)
  }, { signal })
  dialog.addEventListener('pointerup', event => {
    if (drag?.source === 'handle' && drag.id === event.pointerId) finish(event.clientY, event.timeStamp)
  }, { signal })
  function endPointer(event: PointerEvent) {
    if (drag?.source === 'handle' && drag.id === event.pointerId) reset()
  }
  dialog.addEventListener('pointercancel', endPointer, { signal })
  dialog.addEventListener('lostpointercapture', endPointer, { signal })

  dialog.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) {
      reset()
      return
    }
    const target = targetOf(event)
    const body = target?.closest<HTMLElement>('.sheet-body')
    if (!enabled() || !target || !body || body.scrollTop > 1 || target.closest('.sheet-header')) return
    for (let node: Element | null = target; node && node !== body; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) return
    }
    const touch = event.changedTouches[0]
    start('body', touch.identifier, touch.clientX, touch.clientY, event.timeStamp)
  }, { signal, passive: true })
  dialog.addEventListener('touchmove', event => {
    if (drag?.source !== 'body') return
    const touch = event.changedTouches[0]
    if (event.touches.length === 1 && touch.identifier === drag.id)
      move(touch.clientX, touch.clientY, event.timeStamp, event)
    else reset()
  }, { signal, passive: false })
  dialog.addEventListener('touchend', event => {
    const touch = event.changedTouches[0]
    if (drag?.source === 'body' && drag.id === touch.identifier) finish(touch.clientY, event.timeStamp)
  }, { signal })
  dialog.addEventListener('touchcancel', reset, { signal })
  window.addEventListener('resize', reset, { signal })
  window.visualViewport?.addEventListener('resize', reset, { signal })
  return () => {
    listeners.abort()
    reset()
  }
}
