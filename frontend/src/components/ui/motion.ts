export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function motionDuration(style: CSSStyleDeclaration, token: string) {
  const duration = style.getPropertyValue(token).trim()
  return (parseFloat(duration) || 0) * (duration.endsWith('ms') ? 1 : 1000)
}

export function animateEnter(node: HTMLElement, duration: string, initialOpacity = 0) {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
  if (preference.matches) return
  // A toast can mount in its portal while the host moves out of a closing dialog.
  const style = getComputedStyle(document.documentElement)
  const milliseconds = motionDuration(style, duration)
  if (!milliseconds) return
  const animation = node.animate([
    { opacity: initialOpacity, translate: '0 ' + style.getPropertyValue('--space-1') },
    { opacity: 1, translate: 'none' },
  ], { duration: milliseconds, easing: style.getPropertyValue('--ease-enter').trim() || 'ease-out' })
  const cancel = () => { if (preference.matches) animation.cancel() }
  const clean = () => preference.removeEventListener('change', cancel)
  preference.addEventListener('change', cancel)
  void animation.finished.then(clean, clean)
  return () => animation.cancel()
}
