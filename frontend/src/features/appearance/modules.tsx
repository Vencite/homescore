import { BarChart3, Bell, CalendarDays, History, LayoutDashboard, ListChecks, Settings, Wallet, type LucideIcon } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import type { SessionState } from '../../lib/homescore'
import { HistoryView } from '../../views/HistoryView'
import { StatisticsView } from '../../views/StatisticsView'
import { TaskCatalog } from '../../views/TaskCatalog'
import { WeekView } from '../../views/WeekView'
import { CompletionSheet } from '../completions/CompletionSheet'
import { ExpenseOptionsPrefetch, ExpenseSheet } from '../expenses/ExpenseSheet'
import { ExpensesView } from '../expenses/ExpensesView'
import { ReminderComposer, RemindersView, SendReminderButton } from '../reminders/Reminders'
import { ActivityWidget, ExpenseWidget, ReminderWidget, SuggestionsWidget, WeeklyWidget, type WidgetProps } from './DashboardWidgets'

type Choice = { label: string; icon: LucideIcon; ownerOnly?: boolean }
type RouteContext = { session: SessionState; path: string; navigate: (path: string) => void; home: () => ReactNode }
type Destination = Choice & { path: string; shortLabel?: string; alias?: RegExp; contextAction?: string; Component: ComponentType<RouteContext> }
type ActionContext = { session: SessionState; onClose: () => void }
type Action = Choice & { requiresRecipient?: boolean; prepare?: ComponentType<{ session: SessionState }>; context?: ComponentType<{ session: SessionState; open: () => void }>; Component: ComponentType<ActionContext> }
type Widget = Choice & { wide?: boolean; Component: ComponentType<WidgetProps> }

export const settingsRoute = { path: '/ustawienia', label: 'common.settings', icon: Settings }
export const appearancePath = settingsRoute.path + '/wyglad'

export const destinations = {
  home: { path: '/', label: 'common.home', icon: LayoutDashboard, Component: ({ home }) => home() },
  tasks: { path: '/zadania', label: 'common.tasks', icon: ListChecks,
    alias: /^\/(dzisiaj|zalegle|szybkie(?:-punkty)?|pomieszczenia|ustawienia\/zadania)(\/|$)/,
    Component: ({ session, path }) => <TaskCatalog key={path} householdId={session.household.id} path={path} userId={session.user.id} /> },
  week: { path: '/tydzien', label: 'common.week', icon: CalendarDays,
    Component: ({ session }) => <WeekView householdId={session.household.id} /> },
  expenses: { path: '/wydatki', label: 'expense.titleNav', icon: Wallet, contextAction: 'expense',
    Component: ({ session }) => <ExpensesView identity={{ household: session.household.id, actor: session.user.id }} owner={session.user.role === 'owner'} /> },
  statistics: { path: '/statystyki', label: 'statistics.title', shortLabel: 'statistics.navShort', icon: BarChart3,
    Component: ({ session }) => <StatisticsView householdId={session.household.id} /> },
  history: { path: '/historia', label: 'common.history', icon: History,
    Component: ({ session }) => <HistoryView householdId={session.household.id} userId={session.user.id} /> },
  reminders: { path: '/przypomnienia', label: 'reminders.title', icon: Bell, contextAction: 'reminder',
    Component: ({ session, path, navigate }) => <RemindersView key={path} householdId={session.household.id} actor={session.user.id}
      id={path.split('/')[2]} onInbox={() => navigate('/przypomnienia')} /> },
} satisfies Record<string, Destination>

export const quickActions = {
  completion: { label: 'navigation.addCompletion', icon: ListChecks,
    Component: ({ session, onClose }) => <CompletionSheet householdId={session.household.id} onClose={onClose} /> },
  expense: { label: 'expense.add', icon: Wallet, prepare: ExpenseOptionsPrefetch,
    Component: ({ session, onClose }) => <ExpenseSheet identity={{ household: session.household.id, actor: session.user.id }} onClose={onClose} /> },
  reminder: { label: 'reminders.new', icon: Bell, requiresRecipient: true,
    context: ({ session, open }) => <SendReminderButton householdId={session.household.id} actor={session.user.id} dashboard={false} onClick={open} />,
    Component: ({ session, onClose }) => <ReminderComposer householdId={session.household.id} actor={session.user.id} onClose={onClose} /> },
} satisfies Record<string, Action>

export const widgets = {
  weekly: { label: 'dashboard.thisWeek', icon: CalendarDays, wide: true, Component: WeeklyWidget },
  reminders: { label: 'reminders.received', icon: Bell, wide: true, Component: ReminderWidget },
  suggestions: { label: 'dashboard.haveTime', icon: ListChecks, Component: SuggestionsWidget },
  activity: { label: 'dashboard.recent', icon: History, Component: ActivityWidget },
  expenses: { label: 'appearance.expensesWidget', icon: Wallet, Component: ExpenseWidget },
} satisfies Record<string, Widget>

export function available<T extends Choice>(registry: Record<string, T>, role: SessionState['user']['role']) {
  return Object.entries(registry).filter(([, entry]) => !entry.ownerOnly || role === 'owner')
}
export function ordered<T extends Choice>(registry: Record<string, T>, ids: string[], role: SessionState['user']['role']) {
  const choices = new Map(available(registry, role))
  return ids.flatMap(id => {
    const entry = choices.get(id)
    return entry ? [[id, entry] as const] : []
  })
}

export function resolveDestination(path: string, role: SessionState['user']['role']): Destination | 'settings' {
  const choices: [string, Destination][] = available<Destination>(destinations, role)
  return choices.find(([, entry]) => entry.alias?.test(path))?.[1] ??
    choices.find(([, entry]) => path === entry.path)?.[1] ??
    choices.filter(([, entry]) => entry.path !== '/' && path.startsWith(entry.path + '/'))
      .sort(([, first], [, second]) => second.path.length - first.path.length)[0]?.[1] ??
    (path === settingsRoute.path || path.startsWith(settingsRoute.path + '/') ? 'settings' : destinations.home)
}

export type { Action, Choice, Destination, Widget }
