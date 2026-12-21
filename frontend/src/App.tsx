import { useTranslation } from 'react-i18next'
import { ChevronLeft } from 'lucide-react'
import { accountLanguage, guestLanguage, guestLanguageKey, i18n, languages } from './locales/language'
import { CompletionProvider } from './features/completions/CompletionProvider'
import { AppearanceSettings } from './features/appearance/AppearanceSettings'
import { MobileNavigation, Navigation, QuickLauncher, SidebarToggle } from './features/appearance/ShellControls'
import { BrandSygnet, BrandWordmark } from './features/appearance/BrandMark'
import { appearancePath, destinations, ordered, quickActions, resolveDestination, settingsRoute, type Action, type Destination } from './features/appearance/modules'
import { currentLayout, defaultPreferences, uiPreferenceQuery, useLayoutName, useUIPreferences } from './features/appearance/preferences'
import { useHouseholdMembers } from './lib/taskLogs'
import { ToastProvider } from './components/ui/ToastProvider'
import { animateEnter } from './components/ui/motion'
import { UserAvatar } from './components/UserAvatar'
import { ApiUserContext, setApiUser } from './lib/api'
import { useEffect, useEffectEvent, useCallback, useRef, useLayoutEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { renewPush, takeNotificationPath } from './lib/push'
import { loadSession, logout, type SessionState, type GuestSession } from './lib/homescore'
import { AuthShell, LoginScreen, SetupScreen } from './features/auth/AuthScreen'
import { catalogueAdmin, maintenanceTabs } from './features/settings/maintenanceTabs'
import { SettingsTiles } from './features/settings/SettingsTiles'
import { RoomsManager } from './views/RoomsManager'
import { CategoriesManager } from './views/CategoriesManager'
import { DashboardView } from './views/DashboardView'

import { confirmDraftExit, draftState } from './lib/draftGuard'

function getCurrentPath() {
  return window.location.pathname
}

function App() {
  const { t } = useTranslation()
  const [path, setPath] = useState(getCurrentPath)
  const [actionId, setActionId] = useState<string>()
  const startupEligible = useRef(getCurrentPath() === '/')
  const queryClient = useQueryClient()
  const [state, setState] = useState<SessionState | GuestSession | null>(null)
  const [sessionError, setSessionError] = useState('')
  const [reconnecting, setReconnecting] = useState(false)
  const session = state && 'user' in state ? state : null
  const historyIndex = useRef(0)
  const restoringHistory = useRef(false)
  const canLeaveDraft = useCallback(() => confirmDraftExit(t('dialog.discardSummary')), [t])
  useEffect(() => {
    const index = window.history.state?.homescoreIndex
    if (typeof index === 'number') historyIndex.current = index
    else window.history.replaceState({ ...window.history.state, homescoreIndex: historyIndex.current }, '')
  }, [])
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const index = event.state?.homescoreIndex
      if (restoringHistory.current && index === historyIndex.current) {
        restoringHistory.current = false
        return
      }
      if (!canLeaveDraft()) {
        if (typeof index === 'number' && index !== historyIndex.current) {
          restoringHistory.current = true
          window.history.go(historyIndex.current - index)
        } else if (getCurrentPath() !== path) {
          window.history.pushState({ homescoreIndex: historyIndex.current }, '', path)
        }
        return
      }
      restoringHistory.current = false
      if (typeof index === 'number') historyIndex.current = index
      const nextPath = getCurrentPath()
      if (nextPath !== path) {
        startupEligible.current = false
        setActionId(undefined)
        setPath(nextPath)
      }
    }
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (draftState() !== 'clean') {
        event.preventDefault()
        event.returnValue = true
      }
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
      if (!user && currentUser.current) startupEligible.current = getCurrentPath() === '/'
      setActionId(undefined)
    }
    if ('user' in next && startupEligible.current && getCurrentPath() === '/') {
      const layout = currentLayout()
      const prefs = await queryClient.fetchQuery({
        ...uiPreferenceQuery(next.household.id, next.user.id), retry: false,
      }).catch(() => defaultPreferences)
      if (sequence !== sessionRequest.current) return
      if (startupEligible.current && getCurrentPath() === '/') {
        const match = ordered<Destination>(destinations, [prefs[layout].startRoute], next.user.role)[0]?.[1]
        if (match && match.path !== '/') {
          window.history.replaceState(window.history.state, '', match.path + window.location.search + window.location.hash)
          setPath(match.path)
        }
      }
      startupEligible.current = false
    }
    currentUser.current = user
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

  const preferenceQuery = useUIPreferences(session)
  const prefs = preferenceQuery.data ?? defaultPreferences
  const layoutName = useLayoutName()
  const preferences = prefs[layoutName]
  const role = session?.user.role
  const activeRoute = resolveDestination(path, role)
  const activePath = activeRoute === 'settings' ? settingsRoute.path : activeRoute.path
  const configuredActions = ordered<Action>(quickActions, preferences.quickActions, role)
  const recipientCheck = configuredActions.some(([, item]) => item.requiresRecipient)
  const members = useHouseholdMembers(recipientCheck ? session?.household.id ?? '' : '')
  const canSend = members.data?.some(({ active, user }) => active && user !== displayedUserId)
  const launcher = configuredActions.filter(([, entry]) => !entry.requiresRecipient || canSend)
  const context = activeRoute === 'settings' || !activeRoute.contextAction
    ? undefined : ordered<Action>(quickActions, [activeRoute.contextAction], role)[0]
  const preparation = new Map([...launcher, ...(context ? [context] : [])])
  // The floating button is the one consistent place to add anything, on every page and width.
  const floatingLauncher = launcher
  const ActiveAction = actionId ? ordered<Action>(quickActions, [actionId], role)[0]?.[1].Component : undefined
  function openAction(id: string) {
    if (!actionId && canLeaveDraft()) setActionId(id)
  }
  const content = useRef<HTMLDivElement>(null)
  const previousRoute = useRef(activePath)
  useLayoutEffect(() => {
    const changed = previousRoute.current !== activePath
    previousRoute.current = activePath
    const node = content.current
    if (changed && node) return animateEnter(node, '--motion-layout', 0.7)
  }, [activePath])

  const navigate = (nextPath: string) => {
    if (nextPath === path || !canLeaveDraft()) {
      return
    }

    startupEligible.current = false
    window.history.pushState({ homescoreIndex: ++historyIndex.current }, '', nextPath)
    setActionId(undefined)
    setPath(nextPath)
    window.scrollTo(0, 0)
  }

  const openNotification = useEffectEvent(async () => {
    const target = await takeNotificationPath().catch(() => undefined)
    if (target) navigate(target)
  })
  useEffect(() => {
    if (!displayedUserId) return
    void renewPush(displayedUserId).catch(() => undefined)
    const open = () => { if (!document.hidden) void openNotification() }
    const message = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === 'homescore-notification') void openNotification()
    }
    open()
    document.addEventListener('visibilitychange', open)
    navigator.serviceWorker?.addEventListener('message', message)
    return () => {
      document.removeEventListener('visibilitychange', open)
      navigator.serviceWorker?.removeEventListener('message', message)
    }
  }, [displayedUserId])

  const accountChanged = async () => {
    await reloadSession()
    localStorage.setItem('homescore-session', String(Date.now()) + ':' + Math.random())
  }

  const renderMainView = () => {
    if (!session?.household) return null
    if (activeRoute !== 'settings') {
      const View = activeRoute.Component
      return <View session={session} path={path} navigate={navigate}
        home={() => <DashboardView session={session} widgetIds={prefs.dashboard.widgets} navigate={navigate}
          onSearch={() => openAction('completion')} sendReminder={() => openAction('reminder')} />} />
    }
    if (path === appearancePath) return <AppearanceSettings session={session} saved={preferenceQuery.data}
      failed={preferenceQuery.isError} reload={preferenceQuery.refetch} />
    if (path === '/ustawienia/pomieszczenia') {
      return <RoomsManager householdId={session.household.id} />
    }
    if (path === '/ustawienia/kategorie') {
      return <CategoriesManager householdId={session.household.id} />
    }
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
    <button className="profile-link" aria-label={t('navigation.profile')} onClick={() => navigate(settingsRoute.path)}>
      <UserAvatar user={session.user} />
      <strong>{session.user.name || session.user.email}</strong>
      <settingsRoute.icon size={17} aria-hidden="true" />
    </button>
  )
  const settingsTitles: Record<string, string> = {
    [appearancePath]: t('appearance.title'),
    '/ustawienia/kategorie': t('common.categories'),
    '/ustawienia/pomieszczenia': t('common.rooms'),
    '/ustawienia/punktacja': t('common.scoring'),
    '/ustawienia/bilans': t('workload.title'),
    '/ustawienia/api': t('common.integrations'),
    '/ustawienia/poczta': t('mail.title'),
    '/ustawienia/jezyk': t('common.language'),
    '/ustawienia/powiadomienia': t('push.title'),
    '/ustawienia/uzytkownicy': t('common.members'),
    ...(session.user.role === 'owner' ? Object.fromEntries([...maintenanceTabs, catalogueAdmin].map(({ path, label }) => [path, t(label)])) : {}),
  }
  const title = settingsTitles[path] ?? t(activeRoute === 'settings' ? settingsRoute.label : activeRoute.label)
  const collapsed = !prefs.desktop.showLabels
  const shell = (
    <div className={collapsed ? 'app-shell collapsed' : 'app-shell'} key={session.user.id}>
      <aside className="desktop-sidebar">
        <div className="sidebar-head">
          {collapsed ? <BrandSygnet className="sidebar-sygnet" /> : <BrandWordmark className="sidebar-logo" />}
        </div>
        <Navigation activePath={activePath} navigate={navigate} role={role} layout={prefs.desktop} />
        <div className="sidebar-foot">
          {profile}
          <SidebarToggle collapsed={collapsed} preferences={prefs} household={session.household.id} actor={session.user.id} />
        </div>
      </aside>
      <div className="app-frame">
        {layoutName === 'mobile' && <div className="mobile-header">
          <div className="person">
            <MobileNavigation key={path} role={role} layout={prefs.mobile} activePath={activePath} navigate={navigate} />
            <BrandWordmark className="mobile-logo" />
          </div>
          {profile}
        </div>}
        {[...preparation].map(([id, { prepare: Prepare }]) => Prepare ? <Prepare key={id} session={session} /> : null)}
        {ActiveAction && <ActiveAction session={session} onClose={() => setActionId(undefined)} />}
        <main className={activeRoute === 'settings' ? 'view-panel settings-view' : 'view-panel'}>
          <header className="page-head">
            <div className="page-title">
              {settingsTitles[path] && <button type="button" className="icon-button page-back" aria-label={t('navigation.backSettings')}
                title={t('navigation.backSettings')} onClick={() => navigate(settingsRoute.path)}><ChevronLeft aria-hidden="true" /></button>}
              {activePath === destinations.home.path ? <div><Greeting name={session.user.name} /></div> : <h1>{title}</h1>}
            </div>
            <div className="page-actions">
              {context && (() => {
                const [id, { label, icon: Icon, context: ContextButton }] = context
                return ContextButton ? <ContextButton session={session} open={() => openAction(id)} /> :
                  <button type="button" className="primary-button" onClick={() => openAction(id)}>
                    <Icon aria-hidden="true" />{t(label)}
                  </button>
              })()}
              <QuickLauncher entries={floatingLauncher} floating secondary={false} open={openAction} />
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
  return <>
    <h1>{name ? t('dashboard.helloName', { name }) : t('dashboard.hello')}</h1>
    <p className="date">{new Date().toLocaleDateString(languages[accountLanguage(i18n.language, undefined)].format, {
      weekday: 'long', month: 'long', day: 'numeric',
    })}</p>
  </>
}

export default App
