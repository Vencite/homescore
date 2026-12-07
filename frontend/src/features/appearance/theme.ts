export type ThemeChoice = 'system' | 'light' | 'dark'
export type Theme = 'light' | 'dark'

const key = 'homescore:theme'
const query = '(prefers-color-scheme: dark)'

export function resolvedTheme(choice: ThemeChoice, systemDark: boolean): Theme {
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice
}

export function themeChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(key)
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    return 'system'
  }
}

export function applyTheme(choice: ThemeChoice = themeChoice()) {
  const theme = resolvedTheme(choice, window.matchMedia(query).matches)
  document.documentElement.dataset.theme = theme
  // Keep browser chrome on the palette this page actually shows, not the OS one.
  const canvas = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim()
  if (canvas) for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute('content', canvas)
  return theme
}

export function setTheme(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(key)
    else localStorage.setItem(key, choice)
  } catch {
    // The choice lasts for this page when storage is disabled.
  }
  return applyTheme(choice)
}

export function watchTheme() {
  const media = window.matchMedia(query)
  const sync = () => applyTheme()
  const visible = () => { if (!document.hidden) sync() }
  const changed = (event: StorageEvent) => { if (event.key === key) sync() }
  media.addEventListener('change', sync)
  document.addEventListener('visibilitychange', visible)
  window.addEventListener('pageshow', sync)
  window.addEventListener('storage', changed)
  sync()
  return () => {
    media.removeEventListener('change', sync)
    document.removeEventListener('visibilitychange', visible)
    window.removeEventListener('pageshow', sync)
    window.removeEventListener('storage', changed)
  }
}
