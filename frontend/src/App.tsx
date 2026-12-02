import { CompletionProvider } from './features/completions/CompletionProvider'
import { Feedback } from './components/ui/Feedback'
import { UserAvatar } from './components/UserAvatar'
import { useScores } from './lib/weekScore'
import { ApiUserContext, setApiUser } from './lib/api'
import { CompletionSheet } from './features/completions/CompletionSheet'
import { useEffect, useCallback, useRef, useLayoutEffect, useMemo, useState, type ComponentType } from 'react'
import {
  CalendarDays,
  PanelLeftClose,
  PanelLeftOpen,
  History,
  LayoutDashboard,
  ListChecks,
  Plus,
  Settings,
  type LucideProps,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { loadSession, logout, type SessionState } from './lib/homescore'
import { AuthShell, BrandLockup, LoginScreen, SetupScreen } from './features/auth/AuthScreen'
import { maintenanceTabs } from './features/settings/maintenanceTabs'
import { SettingsTiles } from './features/settings/SettingsTiles'
import { TaskCatalog } from './views/TaskCatalog'
import { RoomsManager } from './views/RoomsManager'
import { CategoriesManager } from './views/CategoriesManager'
import { DashboardView } from './views/DashboardView'
import { HistoryView } from './views/HistoryView'
import { WeekView } from './views/WeekView'

type AppRoute = {
  path: string
  label: string
  title: string
  icon: ComponentType<LucideProps>
}

const routes: AppRoute[] = [
  { path: '/', label: 'Start', title: 'Start', icon: LayoutDashboard },
  { path: '/zadania', label: 'Zadania', title: 'Zadania', icon: ListChecks },
  { path: '/tydzien', label: 'Tydzień', title: 'Tydzień', icon: CalendarDays },
  { path: '/historia', label: 'Historia', title: 'Historia', icon: History },
  { path: '/ustawienia', label: 'Ustawienia', title: 'Ustawienia', icon: Settings },
]

function getCurrentPath() {
  return window.location.pathname
}

function getActiveRoute(path: string): AppRoute {
  if (/^\/(dzisiaj|zalegle|szybkie(?:-punkty)?|pomieszczenia|ustawienia\/zadania)(\/|$)/.test(path))
    return routes[1]
  const exact = routes.find((route) => route.path === path)
  if (exact) return exact
  const byPrefix = routes
    .filter((route) => route.path !== '/' && path.startsWith(`${route.path}/`))
    .sort((a, b) => b.path.length - a.path.length)
  return byPrefix[0] ?? routes[0]
}

function App() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('homescore-sidebar') === 'collapsed')
  const [path, setPath] = useState(getCurrentPath)
  const queryClient = useQueryClient()
  const [state, setState] = useState<SessionState | { needsSetup: boolean } | null>(null)
  const [sessionError, setSessionError] = useState('')
  const [reconnecting, setReconnecting] = useState(false)
  const session = state && 'user' in state ? state : null
  useEffect(() => {
    const handlePopState = () => setPath(getCurrentPath())
    window.addEventListener('popstate', handlePopState)

    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const currentUser = useRef<string | undefined>(undefined)
  const sessionRequest = useRef(0)
  const [adding, setAdding] = useState(false)
  const reloadSession = useCallback(async () => {
    const sequence = ++sessionRequest.current
    const next = await loadSession()
    if (sequence !== sessionRequest.current) return
    const user = 'user' in next ? next.user.id : undefined
    if (currentUser.current !== user) {
      queryClient.clear()
      currentUser.current = user
      setAdding(false)
    }
    setSessionError('')
    setReconnecting(false)
    setState(next)
  }, [queryClient])

  useEffect(() => {
    const sync = () => {
      void reloadSession().catch(() => {
        setSessionError('HomeScore jest chwilowo niedostępny. Ponawiam połączenie…')
        setReconnecting(true)
      })
    }
    const visible = () => {
      if (!document.hidden) sync()
    }
    const changed = (event: StorageEvent) => {
      if (event.key === 'homescore-session') sync()
    }
    const lost = () => setReconnecting(true)
    window.addEventListener('homescore-connection-lost', lost)
    sync()
    window.addEventListener('focus', sync)
    window.addEventListener('storage', changed)
    window.addEventListener('homescore-session', sync)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener('homescore-connection-lost', lost)
      window.removeEventListener('focus', sync)
      window.removeEventListener('storage', changed)
      window.removeEventListener('homescore-session', sync)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [reloadSession])

  useEffect(() => {
    if (!reconnecting) return
    const retry = window.setInterval(() => { void reloadSession().catch(() => undefined) }, 3000)
    return () => window.clearInterval(retry)
  }, [reconnecting, reloadSession])

  const displayedUserId = session?.user.id
  useLayoutEffect(() => {
    setApiUser(displayedUserId)
  }, [displayedUserId])

  const activeRoute = useMemo(() => getActiveRoute(path), [path])

  const navigate = (nextPath: string) => {
    if (nextPath === path) {
      return
    }

    window.history.pushState(null, '', nextPath)
    setPath(nextPath)
    window.scrollTo(0, 0)
  }

  const accountChanged = async () => {
    await reloadSession()
    localStorage.setItem('homescore-session', String(Date.now()) + ':' + Math.random())
  }

  const renderMainView = () => {
    if (!session?.household) return null
    if (activeRoute.path === '/') {
      return (
        <DashboardView
          householdId={session.household.id}
          onSearch={() => setAdding(true)}
          onNavigate={navigate}
        />
      )
    }
    if (activeRoute.path === '/zadania')
      return <TaskCatalog key={path} householdId={session.household.id} path={path} />
    if (path === '/historia') {
      return <HistoryView householdId={session.household.id} userId={session.user.id} />
    }
    if (path === '/tydzien') {
      return <WeekView householdId={session.household.id} />
    }
    if (path === '/ustawienia/pomieszczenia') {
      return <RoomsManager householdId={session.household.id} />
    }
    if (path === '/ustawienia/kategorie') {
      return <CategoriesManager householdId={session.household.id} />
    }
    if (activeRoute.path === '/ustawienia') {
      return (
        <SettingsTiles
          path={path}
          onNavigate={navigate}
          householdName={session.household.name}
          user={session.user}
          onLogout={async () => {
            try {
              await logout()
              await accountChanged()
            } catch {
              setSessionError('Nie udało się wylogować.')
            }
          }}
          onProfileSaved={reloadSession}
        />
      )
    }
    return null
  }

  const subview = renderMainView()

  if (!state) {
    return sessionError ? (
      <AuthShell title="Błąd połączenia" summary={sessionError}>
        <button className="primary-button" type="button" onClick={() => window.location.reload()}>
          Spróbuj ponownie
        </button>
      </AuthShell>
    ) : (
      <AuthShell title="Ładowanie" summary="Sprawdzam sesję HomeScore." />
    )
  }

  if (!session) {
    return 'needsSetup' in state && state.needsSetup ? (
      <SetupScreen onCreated={accountChanged} />
    ) : (
      <LoginScreen onLoggedIn={accountChanged} />
    )
  }

  const profile = (
    <button className="profile-link" aria-label="Profil i ustawienia" onClick={() => navigate('/ustawienia')}>
      <UserAvatar user={session.user} />
      <span>
        <strong>{session.user.name || session.user.email}</strong>
        <small>Ustawienia</small>
      </span>
      <Settings size={17} />
    </button>
  )
  const settingsTitles: Record<string, string> = {
    '/ustawienia/kategorie': 'Kategorie',
    '/ustawienia/pomieszczenia': 'Pomieszczenia',
    '/ustawienia/punktacja': 'Punktacja',
    '/ustawienia/api': 'API i integracje',
    '/ustawienia/uzytkownicy': 'Użytkownicy',
    ...(session.user.role === 'owner' ? Object.fromEntries(maintenanceTabs.map(({ path, label }) => [path, label])) : {}),
  }
  const title = settingsTitles[path] ?? activeRoute.title
  const shell = (
    <div className={collapsed ? 'app-shell collapsed' : 'app-shell'} key={session.user.id}>
      <aside className="desktop-sidebar">
        <div className="sidebar-head">
          {collapsed ? <img alt="HomeScore" width="36" src="/brand/homescore_sygnet.svg" /> : <BrandLockup />}
        </div>
        <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="desktop" />
        <button
          aria-label={collapsed ? 'Rozwiń panel boczny' : 'Zwiń panel boczny'}
          aria-expanded={!collapsed}
          className="sidebar-toggle"
          onClick={() => {
            setCollapsed(!collapsed)
            localStorage.setItem('homescore-sidebar', collapsed ? 'expanded' : 'collapsed')
          }}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          {!collapsed && <span>Zwiń panel</span>}
        </button>
        {profile}
      </aside>
      <div className="app-frame">
        <div className="mobile-header">
          <BrandLockup />
          {profile}
        </div>
        {adding && <CompletionSheet householdId={session.household.id} onClose={() => setAdding(false)} />}
        {!adding && <Feedback />}
        <main className="view-panel">
          {settingsTitles[path] && (
            <button className="link" onClick={() => navigate('/ustawienia')}>
              ‹ Ustawienia
            </button>
          )}
          <header className="page-head">
            <div>{activeRoute.path === '/' ? <Greeting name={session.user.name} /> : <h1>{title}</h1>}</div>
            {activeRoute.path !== '/ustawienia' && (
              <button className="primary-button" onClick={() => setAdding(true)}>
                <Plus /> Dodaj wykonanie
              </button>
            )}
          </header>
          {sessionError && !reconnecting && (
            <p className="form-error" role="alert">
              {sessionError}
            </p>
          )}
          {reconnecting && <p role="status">HomeScore jest chwilowo niedostępny. Ponawiam połączenie…</p>}
          {subview}
        </main>
      </div>

      <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="mobile" />
    </div>
  )
  return (
    <ApiUserContext.Provider value={session.user.id}>
      <CompletionProvider key={session.user.id}>{shell}</CompletionProvider>
    </ApiUserContext.Provider>
  )
}

function Greeting({ name }: { name?: string }) {
  const today = useScores().data?.today
  return (
    <>
      {today && (
        <p className="date">
          {new Date(today + 'T12:00:00').toLocaleDateString('pl-PL', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </p>
      )}
      <h1>{name ? 'Cześć, ' + name + '.' : 'Cześć!'}</h1>
    </>
  )
}

function Navigation({
  activePath,
  onNavigate,
  variant,
}: {
  activePath: string
  onNavigate: (path: string) => void
  variant: 'desktop' | 'mobile'
}) {
  return (
    <nav className={`${variant}-nav`} aria-label="Główna nawigacja">
      {routes
        .filter((route) => route.path !== '/ustawienia')
        .map((route) => {
          const Icon = route.icon
          const isActive = route.path === activePath

          return (
            <a
              aria-label={route.title}
              aria-current={isActive ? 'page' : undefined}
              className={isActive ? 'nav-link active' : 'nav-link'}
              href={route.path}
              key={route.path}
              onClick={(event) => {
                event.preventDefault()
                onNavigate(route.path)
              }}
            >
              <Icon aria-hidden="true" />
              <span>{route.label}</span>
            </a>
          )
        })}
    </nav>
  )
}

export default App
