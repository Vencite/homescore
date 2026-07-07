import { useEffect, useMemo, useState, type ComponentType } from 'react'
import {
  CalendarDays,
  Clock3,
  History,
  Home,
  LayoutDashboard,
  ListChecks,
  MapPinned,
  Settings,
  Zap,
  type LucideProps,
} from 'lucide-react'
import { pocketBaseUrl } from './lib/pocketbase'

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
    emptyState: 'Auth i ustawienia kont pojawią się po etapie PocketBase auth.',
    accent: 'lavender',
    icon: Settings,
  },
]

function getCurrentPath() {
  return window.location.pathname
}

function App() {
  const [path, setPath] = useState(getCurrentPath)

  useEffect(() => {
    const handlePopState = () => setPath(getCurrentPath())
    window.addEventListener('popstate', handlePopState)

    return () => window.removeEventListener('popstate', handlePopState)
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

  return (
    <div className="app-shell">
      <aside className="desktop-sidebar" aria-label="Główna nawigacja">
        <div className="brand-lockup">
          <Home aria-hidden="true" />
          <span>HomeScore</span>
        </div>
        <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="desktop" />
      </aside>

      <div className="app-frame">
        <header className="top-bar">
          <div>
            <p className="eyebrow">HomeScore</p>
            <h1>{activeRoute.title}</h1>
          </div>
          <div className="pb-pill" title={pocketBaseUrl}>
            <span>PB</span>
            <strong>dev</strong>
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
              <h3>Placeholder etapu 2</h3>
              <p>{activeRoute.emptyState}</p>
            </article>
            <article className="info-card">
              <Home aria-hidden="true" />
              <h3>PocketBase</h3>
              <p>Panel admina działa osobno pod adresem /_/ na porcie 8090.</p>
            </article>
          </section>
        </main>
      </div>

      <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="mobile" />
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
