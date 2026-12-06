import { Grid2X2, Plus } from 'lucide-react'
import type { MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AnchoredPopover } from '../../components/ui/AnchoredPopover'
import type { SessionState } from '../../lib/homescore'
import { available, destinations, ordered, settingsRoute, type Action, type Destination } from './modules'
import type { LayoutName, LayoutPreference } from './preferences'

type NavigationProps = {
  layout: LayoutPreference
  variant: LayoutName
  activePath?: string
  role: SessionState['user']['role']
  navigate?: (path: string) => void
}

function follow(event: MouseEvent<HTMLAnchorElement>, navigate: (path: string) => void, path: string, close?: () => void) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  close?.()
  navigate(path)
}

export function NavigationLinks({ layout, variant, activePath, role, navigate }: NavigationProps) {
  const { t } = useTranslation()
  const items = ordered<Destination>(destinations, layout.navigation, role)
  return items.map(([id, entry]) => {
    const { icon: Icon, label, shortLabel, path } = entry
    const name = t(label)
    const active = path === activePath
    const content = <><Icon aria-hidden="true" />{layout.showLabels && (
      variant === 'mobile' && shortLabel ? <>
        <span className="mobile-nav-full">{name}</span><span className="mobile-nav-short">{t(shortLabel)}</span>
      </> : <span>{name}</span>
    )}</>
    const className = active ? 'nav-link active' : 'nav-link'
    return navigate ? <a key={id} href={path} aria-label={name} title={variant === 'desktop' && !layout.showLabels ? name : undefined}
      aria-current={active ? 'page' : undefined} className={className} onClick={event => follow(event, navigate, path)}>{content}</a>
      : <span key={id} className={className}>{content}</span>
  })
}

export function Navigation(props: NavigationProps) {
  const { t } = useTranslation()
  return <nav className={props.variant + '-nav'} aria-label={t('navigation.main')}>
    <NavigationLinks {...props} />
  </nav>
}

export function AllModules({ role, labels, activePath, navigate }: {
  role: SessionState['user']['role']; labels?: boolean; activePath: string; navigate: (path: string) => void
}) {
  const { t } = useTranslation()
  const entries = [...available<Destination>(destinations, role).map(([, item]) => item), settingsRoute]
  return <AnchoredPopover align="start" label={t('appearance.allModules')} iconOnly={!labels}
    trigger={<><Grid2X2 aria-hidden="true" />{labels && <span>{t('appearance.allModules')}</span>}</>}>
    {close => entries.map(({ path, label, icon: Icon }) =>
      <a key={path} className={activePath === path ? 'nav-link active' : 'nav-link'} href={path}
        aria-current={activePath === path ? 'page' : undefined} onClick={event => follow(event, navigate, path, close)}>
        <Icon aria-hidden="true" />{t(label)}
      </a>)}
  </AnchoredPopover>
}

export function QuickLauncher({ entries, open }: { entries: (readonly [string, Action])[]; open: (id: string) => void }) {
  const { t } = useTranslation()
  if (!entries.length) return null
  const launcher = 'quick-launch primary-button'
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
