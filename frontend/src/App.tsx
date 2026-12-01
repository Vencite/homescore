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
  Clock3,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MapPinned,
  Settings,
  Zap,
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
import { TodayView } from './views/TodayView'
import { HistoryView } from './views/HistoryView'
import { WeekView } from './views/WeekView'
import { OverdueView } from './views/OverdueView'
import { QuickPointsView } from './views/QuickPointsView'
import { RoomsView } from './views/RoomsView'
import { RoomDetailView } from './views/RoomDetailView'

type AppRoute = {
  path: string
  label: string
  title: string
  eyebrow: string
  summary: string
  emptyState: string
  accent: 'pink' | 'teal' | 'lavender' | 'peach' | 'ochre' | 'cream'
  icon: ComponentType<LucideProps>
}

const routes: AppRoute[] = [
  {
    path: '/',
    label: 'Start',
    title: 'Co zrobić teraz?',
    eyebrow: 'Pulpit',
    summary: 'Rekomendacje zadań na podstawie statusów, punktów i pomieszczeń.',
    emptyState: 'Nie masz jeszcze aktywnych zadań. Dodaj je w Ustawienia → Katalog zadań.',
    accent: 'lavender',
    icon: LayoutDashboard,
  },
  {
    path: '/dzisiaj',
    label: 'Dzisiaj',
    title: 'Dzisiaj',
    eyebrow: 'Start',
    summary: 'Aktywne zadania do odhaczenia dzisiaj.',
    emptyState: 'Nie masz jeszcze aktywnych zadań. Dodaj je w Ustawienia → Katalog zadań.',
    accent: 'teal',
    icon: ListChecks,
  },
  {
    path: '/zalegle',
    label: 'Zaległe',
    title: 'Zaległe',
    eyebrow: 'Priorytet',
    summary: 'Zadania wymagające uwagi: bez historii, zaległe i mocno zaległe.',
    emptyState: 'Brak zaległych zadań. Na ten moment wszystko wygląda dobrze.',
    accent: 'pink',
    icon: Clock3,
  },
  {
    path: '/szybkie-punkty',
    label: 'Szybkie',
    title: 'Szybkie punkty',
    eyebrow: 'Krótki czas',
    summary: 'Szybkie zadania z bieżącym statusem do odhaczenia.',
    emptyState: 'Brak szybkich zadań. Dodaj zadania typu Szybkie w katalogu.',
    accent: 'ochre',
    icon: Zap,
  },
  {
    path: '/pomieszczenia',
    label: 'Pomieszczenia',
    title: 'Pomieszczenia',
    eyebrow: 'Obszary',
    summary: 'Przegląd stanu pomieszczeń w domu.',
    emptyState: 'Brak pomieszczeń. Dodaj je w Ustawienia → Pomieszczenia.',
    accent: 'peach',
    icon: MapPinned,
  },
  {
    path: '/tydzien',
    label: 'Tydzień',
    title: 'Tydzień',
    eyebrow: 'Punkty',
    summary: 'Wynik tygodnia od poniedziałku do niedzieli, cele i punkty gospodarstwa.',
    emptyState: 'Punktacja tygodniowa jest dostępna w widoku Tydzień.',
    accent: 'teal',
    icon: CalendarDays,
  },
  {
    path: '/historia',
    label: 'Historia',
    title: 'Historia',
    eyebrow: 'Wykonania',
    summary: 'Lista wykonanych zadań z filtrami.',
    emptyState: 'Nie ma jeszcze żadnych wykonanych zadań.',
    accent: 'cream',
    icon: History,
  },
  {
    path: '/ustawienia',
    label: 'Ustawienia',
    title: 'Ustawienia',
    eyebrow: 'Konfiguracja',
    summary: 'Zarządzaj katalogiem zadań, pomieszczeniami i kategoriami gospodarstwa.',
    emptyState: 'Wybierz jedną z sekcji poniżej, aby zacząć konfigurować gospodarstwo.',
    accent: 'lavender',
    icon: Settings,
  },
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
    if (path === '/') {
      return (
        <DashboardView
          householdId={session.household.id}
          userId={session.user.id}
          onNavigate={navigate}
        />
      )
    }
    if (path === '/dzisiaj') {
      return (
        <TodayView
          householdId={session.household.id}
          onNavigate={navigate}
        />
      )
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
    if (path === '/zalegle') {
      return (
        <OverdueView
          householdId={session.household.id}
          onNavigate={navigate}
        />
      )
    }
    if (path === '/szybkie-punkty') {
      return (
        <QuickPointsView
          householdId={session.household.id}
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
        <TaskCatalog
          householdId={session.household.id}
          isDesktop={isDesktop}
        />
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
    if (path === '/pomieszczenia') {
      return (
        <RoomsView
          householdId={session.household.id}
          userId={session.user.id}
          isDesktop={isDesktop}
          onNavigate={navigate}
        />
      )
    }
    if (path.startsWith('/pomieszczenia/')) {
      const roomId = path.slice('/pomieszczenia/'.length)
      return (
        <RoomDetailView
          householdId={session.household.id}
          roomId={roomId}
          isDesktop={isDesktop}
          onNavigate={navigate}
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
          <section className={`hero-card accent-${activeRoute.accent}`}>
            <div className="hero-icon">
              <activeRoute.icon aria-hidden="true" />
            </div>
            <div>
              <p className="section-label">{activeRoute.eyebrow}</p>
              <h2>{activeRoute.title}</h2>
              <p>{activeRoute.summary}</p>
            </div>
          </section>

          {subview ?? (
            <section className="placeholder-grid" aria-label="Status widoku">
              <article className="info-card">
                <activeRoute.icon aria-hidden="true" />
                <h3>{activeRoute.title}</h3>
                <p>{activeRoute.emptyState}</p>
                {path === '/' ? (
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => navigate('/ustawienia/zadania')}
                  >
                    Otwórz katalog zadań →
                  </button>
                ) : null}
              </article>
            </section>
          )}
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
