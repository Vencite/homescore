import { ApiUserContext, setApiUser } from './lib/api'
import { CompletionSheet } from './features/completions/CompletionSheet'
import {
  useEffect,
  useCallback,
  useRef,
  useLayoutEffect,
  useMemo,
  useState,
  type ComponentType,
} from 'react'
import {
  CalendarDays,
  History,
  LayoutDashboard,
  LogOut,
  Settings,
  type LucideProps,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { loadSession, logout, type SessionState } from './lib/homescore'
import { AuthShell, BrandLockup, LoginScreen, SetupScreen } from './features/auth/AuthScreen'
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
  { path: '/tydzien', label: 'Tydzień', title: 'Tydzień', icon: CalendarDays },
  { path: '/historia', label: 'Historia', title: 'Historia', icon: History },
  { path: '/ustawienia', label: 'Ustawienia', title: 'Ustawienia', icon: Settings },
]

function getCurrentPath() {
  return window.location.pathname
}

function getActiveRoute(path: string): AppRoute {
  const exact = routes.find((route) => route.path === path)
  if (exact) return exact
  const byPrefix = routes
    .filter((route) => route.path !== '/' && path.startsWith(`${route.path}/`))
    .sort((a, b) => b.path.length - a.path.length)
  return byPrefix[0] ?? routes[0]
}

function App() {
  const [path, setPath] = useState(getCurrentPath)
  const queryClient = useQueryClient()
  const [state, setState] = useState<SessionState | { needsSetup: boolean } | null>(null)
  const [sessionError, setSessionError] = useState('')
  const session = state && 'user' in state ? state : null
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches,
  )

  useEffect(() => {
    const handlePopState = () => setPath(getCurrentPath())
    window.addEventListener('popstate', handlePopState)

    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)')
    const handleChange = () => setIsDesktop(media.matches)
    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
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
    setState(next)
  }, [queryClient])

  useEffect(() => {
    const sync = () => { void reloadSession().catch(() => setSessionError('Nie udało się połączyć z HomeScore.')) }
    const visible = () => { if (!document.hidden) sync() }
    const changed = (event: StorageEvent) => { if (event.key === 'homescore-session') sync() }
    sync()
    window.addEventListener('focus', sync)
    window.addEventListener('storage', changed)
    window.addEventListener('homescore-session', sync)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.removeEventListener('focus', sync)
      window.removeEventListener('storage', changed)
      window.removeEventListener('homescore-session', sync)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [reloadSession])

  const displayedUserId = session?.user.id
  useLayoutEffect(() => { setApiUser(displayedUserId) }, [displayedUserId])

  const activeRoute = useMemo(() => getActiveRoute(path), [path])

  const navigate = (nextPath: string) => {
    if (nextPath === path) {
      return
    }

    window.history.pushState(null, '', nextPath)
    setPath(nextPath)
  }

  const accountChanged = async () => {
    await reloadSession()
    localStorage.setItem('homescore-session', String(Date.now()) + ':' + Math.random())
  }

  const renderMainView = () => {
    if (!session?.household) return null
    if (activeRoute.path === '/') {
      return <DashboardView key={path} householdId={session.household.id}
        initialRoom={path.startsWith('/pomieszczenia/') ? path.slice('/pomieszczenia/'.length) : ''}
        browse={path.startsWith('/pomieszczenia')} onNavigate={navigate} />
    }
    if (path === '/historia') {
      return (
        <HistoryView
          householdId={session.household.id}
          userId={session.user.id}
          isDesktop={isDesktop}
          onNavigate={navigate}
        />
      )
    }
    if (path === '/tydzien') {
      return (
        <WeekView
          householdId={session.household.id}
          isDesktop={isDesktop}
          onNavigate={navigate}
        />
      )
    }
    if (path === '/ustawienia/zadania') {
      return (
        <TaskCatalog householdId={session.household.id} />
      )
    }
    if (path === '/ustawienia/pomieszczenia') {
      return <RoomsManager householdId={session.household.id} isDesktop={isDesktop} />
    }
    if (path === '/ustawienia/kategorie') {
      return <CategoriesManager householdId={session.household.id} isDesktop={isDesktop} />
    }
    if (path === '/ustawienia') {
      return (
        <SettingsTiles
          onNavigate={navigate}
          householdName={session.household.name}
          user={session.user}
          onProfileSaved={reloadSession}
        />
      )
    }
    return null
  }

  const subview = renderMainView()

  if (!state) {
    return sessionError
      ? <AuthShell title="Błąd połączenia" summary={sessionError}>
          <button className="primary-button" type="button" onClick={() => window.location.reload()}>
            Spróbuj ponownie
          </button>
        </AuthShell>
      : <AuthShell title="Ładowanie" summary="Sprawdzam sesję HomeScore." />
  }

  if (!session) {
    return 'needsSetup' in state && state.needsSetup
      ? <SetupScreen onCreated={accountChanged} />
      : <LoginScreen onLoggedIn={accountChanged} />
  }

  const shell = (
    <div className="app-shell" key={session.user.id}>
      <aside className="desktop-sidebar" aria-label="Główna nawigacja">
        <BrandLockup />
        <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="desktop" />
      </aside>

      <div className="app-frame">
        <header className="top-bar">
          <div>
            <p className="eyebrow">{session.household.name}</p>
          </div>
          <div className="top-actions">
            <button type="button" className="primary-button" onClick={() => setAdding(true)}>Dodaj wykonanie</button>
            <div className="account-pill">
              <strong>{session.user.name || session.user.email}</strong>
            </div>
            <button
              className="icon-button"
              type="button"
              aria-label="Wyloguj"
              title="Wyloguj"
              onClick={async () => {
                setSessionError('')
                try {
                  await logout()
                  await accountChanged()
                } catch {
                  setSessionError('Nie udało się wylogować. Spróbuj ponownie.')
                }
              }}
            >
              <LogOut aria-hidden="true" />
            </button>
          </div>
        </header>

        {adding && <CompletionSheet householdId={session.household.id} onClose={() => setAdding(false)} />}
        <main className="view-panel">
          {sessionError && <p className="form-error" role="alert">{sessionError}</p>}
          {activeRoute.path !== '/' && <h1>{activeRoute.title}</h1>}
          {subview}
        </main>
      </div>

      <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="mobile" />
    </div>
  )
  return <ApiUserContext.Provider value={session.user.id}>{shell}</ApiUserContext.Provider>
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
      {routes.map((route) => {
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
