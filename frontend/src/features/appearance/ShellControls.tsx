import { Menu, Plus } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '../../components/ui/Dialog'
import { useTranslation } from 'react-i18next'
import { AnchoredPopover } from '../../components/ui/AnchoredPopover'
import type { SessionState } from '../../lib/homescore'
import { available, destinations, ordered, type Action, type Destination } from './modules'
import type { LayoutPreference } from './preferences'

type NavigationProps = {
  layout: LayoutPreference
  activePath?: string
  role: SessionState['user']['role']
  navigate?: (path: string) => void
}

export function NavigationLinks({ layout, activePath, role, navigate }: NavigationProps) {
  const { t } = useTranslation()
  const items = [
    ...ordered<Destination>(destinations, layout.navigation, role),
    ...available<Destination>(destinations, role).filter(([id]) => !layout.navigation.includes(id)),
  ]
  return items.map(([id, { icon: Icon, label, path }]) => {
    const name = t(label)
    const active = path === activePath
    const content = <><Icon aria-hidden="true" />{layout.showLabels && <span>{name}</span>}</>
    const className = active ? 'nav-link active' : 'nav-link'
    return navigate ? <a key={id} href={path} aria-label={name} title={layout.showLabels ? undefined : name}
      aria-current={active ? 'page' : undefined} className={className} onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
        event.preventDefault()
        navigate(path)
      }}>{content}</a> : <span key={id} className={className}>{content}</span>
  })
}

export function Navigation(props: NavigationProps) {
  const { t } = useTranslation()
  return <nav className="sidebar-nav" aria-label={t('navigation.main')}>
    <NavigationLinks {...props} />
  </nav>
}

export function MobileNavigation({ navigate, ...props }: NavigationProps & { navigate: (path: string) => void }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const label = t('navigation.menu')
  return <>
    <button type="button" className="icon-button mobile-menu-trigger" aria-label={label} aria-haspopup="dialog"
      aria-expanded={open} onClick={() => setOpen(true)}><Menu aria-hidden="true" /></button>
    {open && <Dialog title={label} className="navigation-drawer" swipe={false} onClose={() => setOpen(false)}>
      <div className="sheet-body">
        <Navigation {...props} navigate={path => { setOpen(false); navigate(path) }} />
      </div>
    </Dialog>}
  </>
}

export function QuickLauncher({ entries, floating, open }: { entries: (readonly [string, Action])[]; floating: boolean; open: (id: string) => void }) {
  const { t } = useTranslation()
  if (!entries.length) return null
  const launcher = floating ? 'quick-launch quick-launch-fab primary-button' : 'quick-launch'
  if (entries.length === 1) {
    const [id, { label, icon: Icon }] = entries[0]
    return <button type="button" className={launcher} aria-label={t(label)} onClick={() => open(id)}>
      <Icon aria-hidden="true" /><span>{t(label)}</span>
    </button>
  }
  return <AnchoredPopover label={t('expense.quickActions')} buttonClassName={launcher}
    trigger={<><Plus aria-hidden="true" /><span>{t('expense.quickActions')}</span></>}>
    {close => entries.map(([id, { label, icon: Icon }]) => <button key={id} type="button" onClick={() => { close(); open(id) }}>
      <Icon aria-hidden="true" />{t(label)}
    </button>)}
  </AnchoredPopover>
}
