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
  DoorOpen,
  History,
  Home,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MapPinned,
  Settings,
  Tag,
  UserCircle2,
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
  updateUserProfile,
  type AuthUser,
  type SessionState,
} from './lib/homescore'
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
import { UserAvatar } from './components/UserAvatar'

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
  const [session, setSession] = useState<SessionState | null>(null)
  const [isBooting, setIsBooting] = useState(true)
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

  const activeRoute = useMemo(() => getActiveRoute(path), [path])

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
          userId={session.user.id}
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
          userId={session.user.id}
          onNavigate={navigate}
        />
      )
    }
    if (path === '/szybkie-punkty') {
      return (
        <QuickPointsView
          householdId={session.household.id}
          userId={session.user.id}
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
          userId={session.user.id}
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
          userId={session.user.id}
          roomId={roomId}
          isDesktop={isDesktop}
          onNavigate={navigate}
        />
      )
    }
    return null
  }

  const subview = renderMainView()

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
      title="Zaloguj się"
      summary=""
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

function SettingsTiles({
  onNavigate,
  householdName,
  user,
  onProfileSaved,
}: {
  onNavigate: (path: string) => void
  householdName: string
  user: AuthUser
  onProfileSaved: () => Promise<void>
}) {
  const tiles: Array<{
    key: string
    name: string
    hint: string
    path?: string
    icon: ComponentType<LucideProps>
  }> = [
    {
      key: 'tasks',
      name: 'Katalog zadań',
      hint: 'Twórz, edytuj i archiwizuj zadania gospodarstwa.',
      path: '/ustawienia/zadania',
      icon: ListChecks,
    },
    {
      key: 'rooms',
      name: 'Pomieszczenia',
      hint: 'Zarządzaj słownikiem pomieszczeń.',
      path: '/ustawienia/pomieszczenia',
      icon: DoorOpen,
    },
    {
      key: 'categories',
      name: 'Kategorie',
      hint: 'Zarządzaj kategoriami zadań i ich rodzajami.',
      path: '/ustawienia/kategorie',
      icon: Tag,
    },
  ]

  return (
    <div className="settings-tiles">
      {tiles.map((tile) => {
        const Icon = tile.icon
        return (
          <button
            key={tile.key}
            className="settings-tile"
            type="button"
            onClick={() => tile.path && onNavigate(tile.path)}
          >
            <Icon aria-hidden="true" />
            <span className="settings-tile-name">{tile.name}</span>
            <span className="settings-tile-hint">{tile.hint}</span>
          </button>
        )
      })}
      <ProfileTile user={user} onProfileSaved={onProfileSaved} />
      <article className="settings-tile is-info">
        <Home aria-hidden="true" />
        <span className="settings-tile-name">Gospodarstwo</span>
        <span className="settings-tile-hint">
          {householdName}. Zarządzanie członkami będzie dostępne później.
        </span>
      </article>
    </div>
  )
}

function ProfileTile({
  user,
  onProfileSaved,
}: {
  user: AuthUser
  onProfileSaved: () => Promise<void>
}) {
  const [name, setName] = useState(user.name ?? '')
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [fileInputKey, setFileInputKey] = useState(0)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (!name.trim()) {
      setError('Podaj imię.')
      return
    }
    if (avatarFile) {
      if (avatarFile.size > 5 * 1024 * 1024) {
        setError('Plik jest za duży. Maksymalny rozmiar to 5 MB.')
        return
      }
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(avatarFile.type)) {
        setError('Nieobsługiwany typ pliku. Dozwolone: PNG, JPEG, WebP.')
        return
      }
    }
    setIsSubmitting(true)

    try {
      await updateUserProfile(user.id, { name: name.trim(), avatar: avatarFile })
      await refreshAuth()
      await onProfileSaved()
      setAvatarFile(null)
      setFileInputKey((key) => key + 1)
    } catch (err) {
      const data = (err as { response?: { data?: Record<string, { message?: string }> } | null })?.response?.data
      setError(data?.avatar?.message || data?.name?.message || 'Nie udało się zapisać profilu.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <article className="settings-tile is-info">
      <UserCircle2 aria-hidden="true" />
      <span className="settings-tile-name">Profil</span>
      <span className="settings-tile-hint">
        Zaktualizuj imię i awatar widoczne w całym gospodarstwie.
      </span>
      <form className="profile-form" onSubmit={handleSubmit}>
        <div className="profile-form-head">
          <UserAvatar user={user} size="md" />
        </div>
        <label className="field">
          <span>Imię</span>
          <input
            autoComplete="name"
            name="name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Awatar</span>
          <input
            accept="image/png,image/jpeg,image/webp"
            key={fileInputKey}
            type="file"
            onChange={(event) => setAvatarFile(event.target.files?.[0] ?? null)}
          />
        </label>
        {avatarFile ? (
          <span className="field-hint">Wybrano: {avatarFile.name}</span>
        ) : null}
        {error ? <p className="form-error">{error}</p> : null}
        <button className="primary-button" disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Zapisywanie...' : 'Zapisz profil'}
        </button>
      </form>
    </article>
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
          <h1>{title}</h1>
          {summary ? <p>{summary}</p> : null}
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
