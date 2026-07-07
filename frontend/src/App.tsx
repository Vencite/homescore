import {
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  CalendarDays,
  Clock3,
  History,
  Home,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MapPinned,
  Settings,
  Zap,
  type LucideProps,
} from 'lucide-react'
import { pocketBaseUrl, pb } from './lib/pocketbase'
import {
  createHousehold,
  loadSession,
  login,
  logout,
  refreshAuth,
  shouldKeepStoredAuth,
  type SessionState,
} from './lib/homescore'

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
    label: 'Dzisiaj',
    title: 'Dzisiaj',
    eyebrow: 'Start',
    summary: 'Miejsce na codzienny przegląd domu i najważniejsze skróty.',
    emptyState: 'Dane pojawią się po dodaniu zadań i historii w kolejnych etapach.',
    accent: 'lavender',
    icon: LayoutDashboard,
  },
  {
    path: '/zalegle',
    label: 'Zaległe',
    title: 'Zaległe',
    eyebrow: 'Priorytet',
    summary: 'Lista rzeczy, które dawno nie były zrobione.',
    emptyState: 'Statusy zadań będą liczone dopiero po modelu danych i logice interwałów.',
    accent: 'pink',
    icon: Clock3,
  },
  {
    path: '/szybkie-punkty',
    label: 'Szybkie',
    title: 'Szybkie punkty',
    eyebrow: 'Krótki czas',
    summary: 'Widok na małe zadania dobre do szybkiego odhaczenia.',
    emptyState: 'Punkty i typy zadań pojawią się po katalogu zadań.',
    accent: 'ochre',
    icon: Zap,
  },
  {
    path: '/pomieszczenia',
    label: 'Pokoje',
    title: 'Pomieszczenia',
    eyebrow: 'Obszary',
    summary: 'Przegląd stanu kuchni, łazienki, salonu i innych obszarów.',
    emptyState: 'Kafelki pomieszczeń zostaną podpięte po utworzeniu kolekcji rooms.',
    accent: 'peach',
    icon: MapPinned,
  },
  {
    path: '/tydzien',
    label: 'Tydzień',
    title: 'Tydzień',
    eyebrow: 'Punkty',
    summary: 'Miejsce na wynik tygodnia od poniedziałku do niedzieli.',
    emptyState: 'Cele i punkty tygodniowe są zaplanowane na późniejszy etap.',
    accent: 'teal',
    icon: CalendarDays,
  },
  {
    path: '/historia',
    label: 'Historia',
    title: 'Historia',
    eyebrow: 'Wykonania',
    summary: 'Lista wykonanych zadań i filtrów historii.',
    emptyState: 'Historia będzie dostępna po zapisie wykonań do PocketBase.',
    accent: 'cream',
    icon: History,
  },
  {
    path: '/ustawienia',
    label: 'Ustawienia',
    title: 'Ustawienia',
    eyebrow: 'Konfiguracja',
    summary: 'Miejsce na ustawienia gospodarstwa, pomieszczeń i użytkowników.',
    emptyState: 'Konta i gospodarstwo są już podłączone. Ustawienia struktury zadań pojawią się później.',
    accent: 'lavender',
    icon: Settings,
  },
]

function getCurrentPath() {
  return window.location.pathname
}

function App() {
  const [path, setPath] = useState(getCurrentPath)
  const [session, setSession] = useState<SessionState | null>(null)
  const [isBooting, setIsBooting] = useState(true)

  useEffect(() => {
    const handlePopState = () => setPath(getCurrentPath())
    window.addEventListener('popstate', handlePopState)

    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    let isActive = true

    const boot = async () => {
      if (pb.authStore.isValid && !shouldKeepStoredAuth()) {
        pb.authStore.clear()
      }

      await refreshAuth()
      const nextSession = await loadSession()

      if (isActive) {
        setSession(nextSession)
        setIsBooting(false)
      }
    }

    boot().catch(() => {
      pb.authStore.clear()

      if (isActive) {
        setSession(null)
        setIsBooting(false)
      }
    })

    return () => {
      isActive = false
    }
  }, [])

  const activeRoute = useMemo(
    () => routes.find((route) => route.path === path) ?? routes[0],
    [path],
  )

  const navigate = (nextPath: string) => {
    if (nextPath === path) {
      return
    }

    window.history.pushState(null, '', nextPath)
    setPath(nextPath)
  }

  const reloadSession = async () => {
    setSession(await loadSession())
  }

  if (isBooting) {
    return <AuthShell title="Ładowanie" summary="Sprawdzam sesję HomeScore." />
  }

  if (!session) {
    return (
      <LoginScreen
        onLoggedIn={async () => {
          await reloadSession()
        }}
      />
    )
  }

  if (!session.household) {
    return <HouseholdSetup session={session} onCreated={reloadSession} />
  }

  return (
    <div className="app-shell">
      <aside className="desktop-sidebar" aria-label="Główna nawigacja">
        <BrandLockup />
        <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="desktop" />
      </aside>

      <div className="app-frame">
        <header className="top-bar">
          <div>
            <p className="eyebrow">{session.household.name}</p>
            <h1>{activeRoute.title}</h1>
          </div>
          <div className="top-actions">
            <div className="pb-pill" title={pocketBaseUrl}>
              <span>PB</span>
              <strong>{session.user.name || session.user.email}</strong>
            </div>
            <button
              className="icon-button"
              type="button"
              aria-label="Wyloguj"
              title="Wyloguj"
              onClick={() => {
                logout()
                setSession(null)
              }}
            >
              <LogOut aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="view-panel">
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

          <section className="placeholder-grid" aria-label="Status widoku">
            <article className="info-card">
              <ListChecks aria-hidden="true" />
              <h3>Placeholder etapu 3</h3>
              <p>{activeRoute.emptyState}</p>
            </article>
            <article className="info-card">
              <Home aria-hidden="true" />
              <h3>Gospodarstwo</h3>
              <p>Jesteś zalogowany w gospodarstwie {session.household.name}. Zadania i historia pojawią się w kolejnych etapach.</p>
            </article>
          </section>
        </main>
      </div>

      <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="mobile" />
    </div>
  )
}

function LoginScreen({ onLoggedIn }: { onLoggedIn: () => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      await login(email, password, remember)
      await onLoggedIn()
    } catch {
      setError('Nie udało się zalogować. Sprawdź email i hasło.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="HomeScore"
      summary="Zaloguj się kontem utworzonym ręcznie w panelu PocketBase."
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <label>
          Email
          <input
            autoComplete="email"
            inputMode="email"
            name="email"
            required
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Hasło
          <input
            autoComplete="current-password"
            name="password"
            required
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="checkbox-field">
          <input
            checked={remember}
            type="checkbox"
            onChange={(event) => setRemember(event.target.checked)}
          />
          Zapamiętaj logowanie
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <button className="primary-button" disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Logowanie...' : 'Zaloguj'}
        </button>
      </form>
    </AuthShell>
  )
}

function HouseholdSetup({
  session,
  onCreated,
}: {
  session: SessionState
  onCreated: () => Promise<void>
}) {
  const [name, setName] = useState('Dom')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      await createHousehold(name, session.user)
      await onCreated()
    } catch {
      setError('Nie udało się utworzyć gospodarstwa.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Utwórz gospodarstwo"
      summary="To będzie wspólny kontekst dla użytkowników, zadań i historii."
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <label>
          Nazwa gospodarstwa
          <input
            autoComplete="organization"
            name="household"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <button className="primary-button" disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Tworzenie...' : 'Utwórz gospodarstwo'}
        </button>
        <button
          className="text-button"
          type="button"
          onClick={() => {
            logout()
            window.location.reload()
          }}
        >
          Wyloguj
        </button>
      </form>
    </AuthShell>
  )
}

function AuthShell({
  title,
  summary,
  children,
}: {
  title: string
  summary: string
  children?: ReactNode
}) {
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <BrandLockup />
        <div>
          <p className="eyebrow">Prywatna aplikacja</p>
          <h1>{title}</h1>
          <p>{summary}</p>
        </div>
        {children}
      </section>
    </main>
  )
}

function BrandLockup() {
  return (
    <div className="brand-lockup">
      <img alt="HomeScore" src="/brand/homescore_logo_horizontal.svg" />
    </div>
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
