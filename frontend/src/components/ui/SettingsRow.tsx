import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export function SettingsRow({ icon: Icon, title, description, children }: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  return <div className="settings-row">
    <Icon aria-hidden="true" />
    <div className="row-copy"><h3>{title}</h3>{description && <p>{description}</p>}</div>
    <div className="page-actions">{children}</div>
  </div>
}
