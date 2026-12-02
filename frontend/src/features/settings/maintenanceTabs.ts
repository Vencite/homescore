import { Activity, HardDrive, RefreshCw } from 'lucide-react'

export const maintenanceTabs = [
  { path: '/ustawienia/kopie-zapasowe', label: 'Kopie zapasowe', icon: HardDrive },
  { path: '/ustawienia/aktualizacje', label: 'Aktualizacje', icon: RefreshCw },
  { path: '/ustawienia/diagnostyka', label: 'Diagnostyka', icon: Activity },
]
