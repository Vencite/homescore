import { useTranslation } from 'react-i18next'
import { Search } from 'lucide-react'
import { appearancePath, ordered, widgets, type Widget } from '../features/appearance/modules'
import type { WidgetProps } from '../features/appearance/DashboardWidgets'

export function DashboardView({ widgetIds, onSearch, ...widgetProps }: WidgetProps & { widgetIds: string[]; onSearch: () => void }) {
  const { t } = useTranslation()
  const enabled = ordered<Widget>(widgets, widgetIds, widgetProps.session.user.role)
  return <div className="stack">
    <button className="search-launch" onClick={onSearch}><Search aria-hidden="true" />{t('dashboard.search')}</button>
    {enabled.length > 0 ? <div className="dashboard-columns">
      {enabled.map(([id, { wide, Component }]) => <div key={id} className={wide ? 'dashboard-wide' : undefined}>
        <Component {...widgetProps} />
      </div>)}
    </div> : <div className="card">
      <p>{t('appearance.noWidgets')}</p>
      <button className="link" onClick={() => widgetProps.navigate(appearancePath)}>{t('appearance.title')}</button>
    </div>}
  </div>
}
