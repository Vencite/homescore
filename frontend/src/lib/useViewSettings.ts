import { useState } from 'react'

export function useViewSettings<T>(key: string, defaults: T, decode: (stored: string | null) => T) {
  const [value, setValue] = useState(() => {
    try { return decode(localStorage.getItem(key)) } catch { return defaults }
  })
  return [value, (next: T) => {
    setValue(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Keep the current view usable. */ }
  }] as const
}

