import { Menu, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Dialog } from '../../components/ui/Dialog'
import { useTranslation } from 'react-i18next'
import { AnchoredPopover } from '../../components/ui/AnchoredPopover'
import type { SessionState } from '../../lib/homescore'
import { useToast } from '../../lib/toast'
import { announcePreferences, uiPreferenceKey, updatePreferences, type UIPreferences } from './preferences'
import { available, destinations, ordered, type Action, type Destination } from './modules'
import type { LayoutPreference } from './preferences'

type NavigationProps = {
  layout: LayoutPreference
  activePath?: string
  role: SessionState['user']['role']
  navigate?: (path: string) => void
}

export function SidebarToggle({ collapsed, preferences, household, actor }: {
  collapsed: boolean; preferences: UIPreferences; household: string; actor: string
}) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const notify = useToast()
  const [pending, setPending] = useState(false)
  const key = uiPreferenceKey(household, actor)
  async function toggle() {
    if (pending) return
    setPending(true)
    const desktop = { ...preferences.desktop, showLabels: collapsed }
    const next = { ...preferences, desktop }
    try {
      const saved = await updatePreferences(next, actor)
      cache.setQueryData<UIPreferences>(key, old => !old || old.revision <= saved.revision ? saved : old)
      announcePreferences(household, actor, saved.revision)
    } catch {
      notify({ text: t('appearance.saveFailed'), variant: 'error' })
    } finally {
      setPending(false)
    }
  }
  const label = t(collapsed ? 'navigation.expandSidebar' : 'navigation.collapseSidebar')
  return <button type="button" className="icon-button sidebar-toggle" aria-label={label} title={label}
    aria-expanded={!collapsed} disabled={pending} onClick={() => void toggle()}>
    {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
  </button>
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
  useEffect(() => {
    // Drag from the left edge to slide the drawer out; taps and Esc still work.
    let start: { x: number; y: number } | undefined
    const begin = (event: TouchEvent) => {
      const touch = event.touches[0]
      start = event.touches.length === 1 && !open && touch.clientX <= 32 && !document.querySelector('dialog[open]')
        ? { x: touch.clientX, y: touch.clientY } : undefined
    }
    const move = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (!start || !touch) return
      const dx = touch.clientX - start.x
      if (dx >= 48 && dx >= Math.abs(touch.clientY - start.y) * 2) {
        start = undefined
        setOpen(true)
      }
    }
    const end = () => { start = undefined }
    document.addEventListener('touchstart', begin, { passive: true })
    document.addEventListener('touchmove', move, { passive: true })
    document.addEventListener('touchend', end, { passive: true })
    document.addEventListener('touchcancel', end, { passive: true })
    return () => {
      document.removeEventListener('touchstart', begin)
      document.removeEventListener('touchmove', move)
      document.removeEventListener('touchend', end)
      document.removeEventListener('touchcancel', end)
    }
  }, [open])
  return <>
    <button type="button" className="icon-button mobile-menu-trigger" aria-label={label} aria-haspopup="dialog"
      aria-expanded={open} onClick={() => setOpen(true)}><Menu aria-hidden="true" /></button>
    {open && <Dialog title={label} className="navigation-drawer" swipe={false} onClose={() => setOpen(false)}>
      <div className="sheet-body">
        <Navigation {...props} layout={{ ...props.layout, showLabels: true }} navigate={path => { setOpen(false); navigate(path) }} />
      </div>
    </Dialog>}
  </>
}

export function QuickLauncher({ entries, floating, secondary, open }: { entries: (readonly [string, Action])[]; floating: boolean; secondary: boolean; open: (id: string) => void }) {
  const { t } = useTranslation()
  if (!entries.length) return null
  const launcher = floating ? 'quick-launch quick-launch-fab primary-button' : secondary ? 'quick-launch quick-launch-secondary' : 'quick-launch'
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
