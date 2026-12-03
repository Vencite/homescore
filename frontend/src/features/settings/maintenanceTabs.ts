import { Activity, HardDrive, RefreshCw, Trash2 } from 'lucide-react'

export const maintenanceTabs = [
  { path: '/ustawienia/kopie-zapasowe', label: 'maintenance.backups', icon: HardDrive },
  { path: '/ustawienia/aktualizacje', label: 'maintenance.updates', icon: RefreshCw, Trash2 },
  { path: '/ustawienia/diagnostyka', label: 'maintenance.diagnostics', icon: Activity },
]

export const catalogueAdmin = { path: '/ustawienia/zarzadzanie-katalogiem', label: 'catalogueDeletion.title', icon: Trash2 }
