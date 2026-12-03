import type { ReactNode } from 'react'

export function FilterLayout({ children, panel }: { children: ReactNode; panel: ReactNode }) {
  return <div className="filter-layout">
    <div className="filter-content">{children}</div>
    {panel}
  </div>
}
