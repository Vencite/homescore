import { useTranslation } from 'react-i18next'
import { accountLanguage, guestLanguage, guestLanguageKey, i18n, languages } from './locales/language'
import { CompletionProvider } from './features/completions/CompletionProvider'
import { AnchoredPopover } from './components/ui/AnchoredPopover'
import { ExpenseSheet } from './features/expenses/ExpenseSheet'
import { ExpensesView } from './features/expenses/ExpensesView'
import { useExpenseOptions, type Identity } from './features/expenses/expenses'
import { ToastProvider } from './components/ui/ToastProvider'
import { animateEnter } from './components/ui/motion'
import { UserAvatar } from './components/UserAvatar'
import { useScores } from './lib/weekScore'
import { ApiUserContext, setApiUser } from './lib/api'
import { CompletionSheet } from './features/completions/CompletionSheet'
import { useEffect, useCallback, useRef, useLayoutEffect, useMemo, useState, type ComponentType } from 'react'
import {
  BarChart3,
  Bell,
  CalendarDays,
  PanelLeftClose,
  PanelLeftOpen,
  History,
  LayoutDashboard,
  ListChecks,
  Plus,
  Wallet,
  Settings,
  type LucideProps,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { loadSession, logout, type SessionState, type GuestSession } from './lib/homescore'
import { AuthShell, BrandLockup, LoginScreen, SetupScreen } from './features/auth/AuthScreen'
import { catalogueAdmin, maintenanceTabs } from './features/settings/maintenanceTabs'
import { SettingsTiles } from './features/settings/SettingsTiles'
import { TaskCatalog } from './views/TaskCatalog'
import { RoomsManager } from './views/RoomsManager'
import { CategoriesManager } from './views/CategoriesManager'
import { ReminderComposer, RemindersView, SendReminderButton } from './features/reminders/Reminders'
import { DashboardView } from './views/DashboardView'
import { HistoryView } from './views/HistoryView'
import { StatisticsView } from './views/StatisticsView'
import { WeekView } from './views/WeekView'

type AppRoute = {
  path: string
  label: string
  title: string
  icon: ComponentType<LucideProps>
}

const routes: AppRoute[] = [
  { path: '/', label: 'common.home', title: 'common.home', icon: LayoutDashboard },
  { path: '/zadania', label: 'common.tasks', title: 'common.tasks', icon: ListChecks },
  { path: '/tydzien', label: 'common.week', title: 'common.week', icon: CalendarDays },
  { path: '/wydatki', label: 'expense.titleNav', title: 'expense.titleNav', icon: Wallet },
  { path: '/statystyki', label: 'statistics.title', title: 'statistics.title', icon: BarChart3 },
  { path: '/historia', label: 'common.history', title: 'common.history', icon: History },
  { path: '/przypomnienia', label: 'reminders.title', title: 'reminders.title', icon: Bell },
  { path: '/ustawienia', label: 'common.settings', title: 'common.settings', icon: Settings },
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
  const { t } = useTranslation()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('homescore-sidebar') === 'collapsed')
  const [path, setPath] = useState(getCurrentPath)
  const [adding, setAdding] = useState(false)
  const [addingExpense, setAddingExpense] = useState(false)
  const [sendingReminder, setSendingReminder] = useState(false)
  const queryClient = useQueryClient()
  const [state, setState] = useState<SessionState | GuestSession | null>(null)
  const [sessionError, setSessionError] = useState('')
  const [reconnecting, setReconnecting] = useState(false)
  const session = state && 'user' in state ? state : null
  const canLeaveDraft = useCallback(() => {
    const draft = document.querySelector<HTMLElement>('[data-inline-draft]')?.dataset.inlineDraft
    return draft !== 'pending' && (draft !== 'dirty' || window.confirm(t('dialog.discardSummary')))
  }, [t])
  useEffect(() => {
    const handlePopState = () => {
      if (canLeaveDraft()) {
        const nextPath = getCurrentPath()
        if (nextPath !== path) {
          setAdding(false)
          setAddingExpense(false)
          setSendingReminder(false)
          setPath(nextPath)
        }
      } else window.history.pushState(null, '', path)
    }
    const beforeUnload = (event: BeforeUnloadEvent) => {
      const draft = document.querySelector<HTMLElement>('[data-inline-draft]')?.dataset.inlineDraft
      if (draft && draft !== 'clean') event.preventDefault()
    }
    window.addEventListener('beforeunload', beforeUnload)
    window.addEventListener('popstate', handlePopState)

    return () => {
      window.removeEventListener('popstate', handlePopState)
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [path, canLeaveDraft])

  const currentUser = useRef<string | undefined>(undefined)
  const sessionRequest = useRef(0)
  const reloadSession = useCallback(async () => {
    const sequence = ++sessionRequest.current
    const next = await loadSession()
    if (sequence !== sessionRequest.current) return
    const user = 'user' in next ? next.user.id : undefined
    if (currentUser.current !== user) {
      queryClient.clear()
      currentUser.current = user
      setAdding(false)
      setAddingExpense(false)
      setSendingReminder(false)
    }
    setSessionError('')
    setReconnecting(false)
    void i18n.changeLanguage('user' in next
      ? accountLanguage(next.user.locale, next.household.locale)
      : guestLanguage(localStorage.getItem(guestLanguageKey), navigator.languages))
    setState(next)
  }, [queryClient])

  useEffect(() => {
    const sync = () => {
      void reloadSession().catch(() => {
        setSessionError('auth.reconnecting')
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
  const content = useRef<HTMLDivElement>(null)
  const previousRoute = useRef(activeRoute.path)
  useLayoutEffect(() => {
    const changed = previousRoute.current !== activeRoute.path
    previousRoute.current = activeRoute.path
    const node = content.current
    if (changed && node) return animateEnter(node, '--motion-layout', 0.7)
  }, [activeRoute.path])

  const navigate = (nextPath: string) => {
    if (nextPath === path || !canLeaveDraft()) {
      return
    }

    window.history.pushState(null, '', nextPath)
    setAdding(false)
    setAddingExpense(false)
    setSendingReminder(false)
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
          actor={session.user.id}
          onReminders={(id) => navigate(id ? '/przypomnienia/' + encodeURIComponent(id) : '/przypomnienia')}
          onSearch={() => setAdding(true)}
          onSendReminder={() => { if (canLeaveDraft()) setSendingReminder(true) }}
          onNavigate={navigate}
        />
      )
    }
    if (activeRoute.path === '/zadania')
      return <TaskCatalog key={path} householdId={session.household.id} path={path} userId={session.user.id} />
    if (activeRoute.path === '/wydatki') return <ExpensesView
      identity={{ household: session.household.id, actor: session.user.id }} owner={session.user.role === 'owner'} />
    if (path === '/statystyki') return <StatisticsView householdId={session.household.id} />
    if (activeRoute.path === '/przypomnienia') return <RemindersView key={path} householdId={session.household.id} actor={session.user.id}
      id={path.split('/')[2]} onInbox={() => navigate('/przypomnienia')} />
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
          householdLocale={accountLanguage(undefined, session.household.locale)}
          user={session.user}
          onLogout={async () => {
            try {
              await logout()
              await accountChanged()
            } catch {
              setSessionError('auth.logoutFailed')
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
      <AuthShell title={t('auth.connectionError')} summary={t(sessionError)}>
        <button className="primary-button" type="button" onClick={() => window.location.reload()}>
          {t('common.retry')}
        </button>
      </AuthShell>
    ) : (
      <AuthShell title={t('common.loading')} summary={t('auth.checkSession')} />
    )
  }

  if (!session) {
    return 'needsSetup' in state && state.needsSetup ? (
      <SetupScreen onCreated={accountChanged} currencies={state.expense_currencies ?? { PLN: 2 }} />
    ) : (
      <LoginScreen onLoggedIn={accountChanged} />
    )
  }

  const profile = (
    <button className="profile-link" aria-label={t('navigation.profile')} onClick={() => navigate('/ustawienia')}>
      <UserAvatar user={session.user} />
      <span>
        <strong>{session.user.name || session.user.email}</strong>
        <small>{t('common.settings')}</small>
      </span>
      <Settings size={17} />
    </button>
  )
  const settingsTitles: Record<string, string> = {
    '/ustawienia/kategorie': t('common.categories'),
    '/ustawienia/pomieszczenia': t('common.rooms'),
    '/ustawienia/punktacja': t('common.scoring'),
    '/ustawienia/bilans': t('workload.title'),
    '/ustawienia/bilans/punktacja': t('workload.title'),
    '/ustawienia/api': t('common.integrations'),
    '/ustawienia/poczta': t('mail.title'),
    '/ustawienia/jezyk': t('common.language'),
    '/ustawienia/uzytkownicy': t('common.members'),
    ...(session.user.role === 'owner' ? Object.fromEntries([...maintenanceTabs, catalogueAdmin].map(({ path, label }) => [path, t(label)])) : {}),
  }
  const title = settingsTitles[path] ?? t(activeRoute.title)
  const expenseIdentity = { household: session.household.id, actor: session.user.id }
  const shell = (
    <div className={collapsed ? 'app-shell collapsed' : 'app-shell'} key={session.user.id}>
      <aside className="desktop-sidebar">
        <div className="sidebar-head">
          {collapsed ? <img alt="HomeScore" width="36" src="/brand/homescore_sygnet.svg" /> : <img alt="HomeScore" className="sidebar-logo" width="140" src="/brand/homescore_logotyp.svg" />}
        </div>
        <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="desktop" />
        <button
          aria-label={collapsed ? t('navigation.expandSidebar') : t('navigation.collapseSidebar')}
          aria-expanded={!collapsed}
          className="sidebar-toggle"
          onClick={() => {
            setCollapsed(!collapsed)
            localStorage.setItem('homescore-sidebar', collapsed ? 'expanded' : 'collapsed')
          }}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          {!collapsed && <span>{t('navigation.collapse')}</span>}
        </button>
        {profile}
      </aside>
      <div className="app-frame">
        <div className="mobile-header">
          <BrandLockup />
          <div className="page-actions">
            <button type="button" className="icon-button" aria-label={t('reminders.title')}
              onClick={() => navigate('/przypomnienia')}><Bell aria-hidden="true" /></button>
            {profile}
          </div>
        </div>
        {sendingReminder && <ReminderComposer householdId={session.household.id} actor={session.user.id} onClose={() => setSendingReminder(false)} />}
        <ExpenseOptionsPrefetch identity={expenseIdentity} />
        {addingExpense && <ExpenseSheet identity={expenseIdentity} onClose={() => setAddingExpense(false)} />}
        {adding && <CompletionSheet householdId={session.household.id} onClose={() => setAdding(false)} />}
        <main className={activeRoute.path === '/ustawienia' ? 'view-panel settings-view' : 'view-panel'}>
          {settingsTitles[path] && (
            <button className="link" onClick={() => navigate('/ustawienia')}>
              {t('navigation.backSettings')}
            </button>
          )}
          <header className="page-head">
            <div>{activeRoute.path === '/' ? <Greeting name={session.user.name} /> : <h1>{title}</h1>}</div>
            <div className="page-actions">
              {activeRoute.path === '/przypomnienia' && (
                <SendReminderButton householdId={session.household.id} actor={session.user.id} dashboard={false}
                  onClick={() => { if (canLeaveDraft()) setSendingReminder(true) }} />
              )}
              {activeRoute.path === '/wydatki' ?
                <button type="button" className="completion-launch primary-button" aria-label={t('expense.add')}
                  onClick={() => { if (canLeaveDraft()) setAddingExpense(true) }}>
                  <Wallet aria-hidden="true" /><span>{t('expense.add')}</span>
                </button> :
                <AnchoredPopover label={t('expense.quickActions')} buttonClassName="completion-launch primary-button"
                  trigger={<><Plus aria-hidden="true" /><span>{t('expense.quickActions')}</span></>}>
                  {close => <>
                    <button type="button" onClick={() => { close(); if (canLeaveDraft()) setAdding(true) }}>
                      <ListChecks aria-hidden="true" />{t('navigation.addCompletion')}
                    </button>
                    <button type="button" onClick={() => { close(); if (canLeaveDraft()) setAddingExpense(true) }}>
                      <Wallet aria-hidden="true" />{t('expense.add')}
                    </button>
                  </>}
                </AnchoredPopover>}
            </div>
          </header>
          {sessionError && !reconnecting && (
            <p className="form-error" role="alert">
              {t(sessionError)}
            </p>
          )}
          {reconnecting && <p role="status">{t('auth.reconnecting')}</p>}
          <div ref={content}>{subview}</div>
        </main>
      </div>

      <Navigation activePath={activeRoute.path} onNavigate={navigate} variant="mobile" />
    </div>
  )
  return (
    <ApiUserContext.Provider value={session.user.id}>
      <ToastProvider key={session.household.id + '/' + session.user.id}>
        <CompletionProvider>{shell}</CompletionProvider>
      </ToastProvider>
    </ApiUserContext.Provider>
  )
}

function Greeting({ name }: { name?: string }) {
  const { t, i18n } = useTranslation()
  const today = useScores().data?.today
  return (
    <>
      <h1>{name ? t('dashboard.helloName', { name }) : t('dashboard.hello')}</h1>
      {today && (
        <p className="date">
          {new Date(today + 'T12:00:00').toLocaleDateString(languages[accountLanguage(i18n.language, undefined)].format, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </p>
      )}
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
  const { t } = useTranslation()
  return (
    <nav className={`${variant}-nav`} aria-label={t('navigation.main')}>
      {routes
        .filter((route) => route.path !== '/ustawienia' && (variant === 'desktop' || route.path !== '/przypomnienia'))
        .map((route) => {
          const Icon = route.icon
          const isActive = route.path === activePath

          return (
            <a
              aria-label={t(route.title)}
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
              {route.path === '/statystyki' && variant === 'mobile' ? <>
                <span className="mobile-nav-full">{t(route.label)}</span>
                <span className="mobile-nav-short">{t('statistics.navShort')}</span>
              </> : <span>{t(route.label)}</span>}
            </a>
          )
        })}
    </nav>
  )
}

function ExpenseOptionsPrefetch({ identity }: { identity: Identity }) {
  useExpenseOptions(identity)
  return null
}

export default App
