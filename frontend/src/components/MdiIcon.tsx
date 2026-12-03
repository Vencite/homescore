import { Box } from 'lucide-react'
import { mdiPaths } from './mdiPaths'

export default function MdiIcon({ name }: { name: string }) {
  if (!Object.hasOwn(mdiPaths, name)) return <Box size={18} aria-hidden="true" />
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
    <path d={mdiPaths[name]} />
  </svg>
}
