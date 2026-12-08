import { useRef, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Plus, X, SunMoon, Navigation, Eye, Zap, LayoutDashboard } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { QueryState } from '../../components/ui/JournalRows'
import { ApiError, errorMessage, getApiUser } from '../../lib/api'
import type { SessionState } from '../../lib/homescore'
import { useToast } from '../../lib/toast'
import { available, destinations, quickActions, widgets, type Choice, type Destination, type Action, type Widget } from './modules'
import { announcePreferences, currentLayout, defaultPreferences, mobileBounds, uiPreferenceKey, updatePreferences,
  type LayoutName, type LayoutPreference, type UIPreferences } from './preferences'
import { NavigationLinks } from './ShellControls'
import { setTheme, themeChoice, type ThemeChoice } from './theme'

export function AppearanceSettings({ session, saved, failed, reload }: {
  session: SessionState; saved?: UIPreferences; failed: boolean; reload: () => Promise<unknown>
}) {
  if (!saved) return <QueryState failed={failed} retry={reload} />
  return <Editor session={session} saved={saved} reload={reload} />
}

function Editor({ session, saved, reload }: { session: SessionState; saved: UIPreferences; reload: () => Promise<unknown> }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const notify = useToast()
  const [variant, setVariant] = useState<LayoutName>(currentLayout)
  const [editing, setEditing] = useState<UIPreferences>()
  const [pending, setPending] = useState(false)
  const [theme, setThemeChoice] = useState<ThemeChoice>(themeChoice)
  const [conflict, setConflict] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const draft = editing ?? saved
  const layout = draft[variant]
  const dirty = Boolean(editing) && JSON.stringify(draft) !== JSON.stringify(saved)
  const role = session.user.role
  const destinationOptions = available<Destination>(destinations, role)
  const actionOptions = available<Action>(quickActions, role)
  const widgetOptions = available<Widget>(widgets, role)
  const key = uiPreferenceKey(session.household.id, session.user.id)
  const stale = conflict || Boolean(editing && draft.revision !== saved.revision)
  const min = variant === 'mobile' ? mobileBounds.min : 0
  const max = variant === 'mobile' ? mobileBounds.max : destinationOptions.length

  function editLayout(change: Partial<LayoutPreference>) {
    setEditing({ ...draft, [variant]: { ...layout, ...change } })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!dirty || stale || lock.current || getApiUser() !== session.user.id) return
    lock.current = true
    setPending(true)
    setError('')
    try {
      const updated = await updatePreferences(draft, session.user.id)
      if (getApiUser() !== session.user.id) return
      await cache.cancelQueries({ queryKey: key })
      if (getApiUser() !== session.user.id) return
      cache.setQueryData<UIPreferences>(key, old => !old || old.revision <= updated.revision ? updated : old)
      announcePreferences(session.household.id, session.user.id, updated.revision)
      setEditing(undefined)
      notify({ text: t('appearance.saved') })
    } catch (failure) {
      if (getApiUser() !== session.user.id) return
      if (failure instanceof ApiError && failure.status === 409) {
        setConflict(true)
        void reload()
      } else setError(errorMessage(failure, t('appearance.saveFailed')))
    } finally { lock.current = false; setPending(false) }
  }

  async function reloadDraft() {
    if (pending || dirty && !window.confirm(t('dialog.discardSummary'))) return
    setPending(true)
    try {
      await reload()
      setEditing(undefined)
      setConflict(false)
      setError('')
    } finally { setPending(false) }
  }

  return <form className="stack" onSubmit={save} data-inline-draft={pending ? 'pending' : dirty ? 'dirty' : 'clean'}>
    <div className="segments" role="group" aria-label={t('appearance.layout')}>
      {(['mobile', 'desktop'] as const).map(item => <button key={item} type="button" aria-pressed={variant === item}
        onClick={() => setVariant(item)}>{t(item === 'mobile' ? 'appearance.mobile' : 'appearance.desktop')}</button>)}
    </div>
    <section className="card">
      <h2><SunMoon aria-hidden="true" />{t('appearance.theme')}</h2>
      <div className="segments" role="group" aria-label={t('appearance.theme')}>
        {(['system', 'light', 'dark'] as const).map(item => <button key={item} type="button"
          aria-pressed={theme === item} onClick={() => { setThemeChoice(item); setTheme(item) }}>
          {t('appearance.theme' + item.charAt(0).toUpperCase() + item.slice(1))}
        </button>)}
      </div>
      <p>{t('appearance.themeHelp')}</p>
    </section>
    <div className="dashboard-columns">
      <section className="card">
        <h2><Navigation aria-hidden="true" />{t('navigation.main')}</h2>
        <p>{t('appearance.navigationOrder')}</p>
        <label><input type="checkbox" checked={layout.showLabels} disabled={pending}
          onChange={event => editLayout({ showLabels: event.target.checked })} />{t('appearance.labels')}</label>
        {variant === 'mobile' && <p>{t('appearance.mobileCount', { count: layout.navigation.length, min, max })}</p>}
        <OrderedChoices choices={destinationOptions} ids={layout.navigation} min={min} max={max} pending={pending}
          change={navigation => editLayout({ navigation })} />
      </section>
      <section className="card">
        <h2><Eye aria-hidden="true" />{t('appearance.preview')}</h2>
        <div className="preference-preview desktop" role="group" aria-label={t('appearance.preview')}>
          <NavigationLinks layout={layout} role={role} activePath={destinationOptions.find(([id]) => id === layout.startRoute)?.[1].path} />
        </div>
        <label>{t('appearance.start')}
          <select value={layout.startRoute} disabled={pending} onChange={event => editLayout({ startRoute: event.target.value })}>
            {destinationOptions.map(([id, entry]) => <option key={id} value={id}>{t(entry.label)}</option>)}
          </select>
        </label>
        <p>{t('appearance.startHelp')}</p>
      </section>
      <section className="card">
        <h2><Zap aria-hidden="true" />{t('expense.quickActions')}</h2>
        <OrderedChoices choices={actionOptions} ids={layout.quickActions} pending={pending}
          change={quickActions => editLayout({ quickActions })} />
      </section>
      <section className="card">
        <h2><LayoutDashboard aria-hidden="true" />{t('appearance.widgets')}</h2>
        {draft.dashboard.widgets.length > 0 && <div className="preference-preview mobile" role="group" aria-label={t('appearance.preview')}>
          {draft.dashboard.widgets.flatMap(id => {
            const widget = widgetOptions.find(([key]) => key === id)?.[1]
            return widget ? [<span key={id} className="nav-link"><widget.icon aria-hidden="true" />{t(widget.label)}</span>] : []
          })}
        </div>}
        <OrderedChoices choices={widgetOptions} ids={draft.dashboard.widgets} pending={pending}
          change={widgets => setEditing({ ...draft, dashboard: { widgets } })} />
      </section>
    </div>
    {stale && <div className="toolbar">
      <p role="alert">{t('errors.ui_preferences_stale')}</p>
      <button type="button" disabled={pending} onClick={() => void reloadDraft()}>{t('appearance.reload')}</button>
    </div>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="toolbar">
      <button type="button" disabled={pending || stale} onClick={() => setEditing({ ...defaultPreferences, revision: draft.revision })}>{t('appearance.reset')}</button>
      <button type="submit" className="primary-button" disabled={!dirty || pending || stale}>{t(pending ? 'common.saving' : 'common.saveChanges')}</button>
    </div>
  </form>
}

function OrderedChoices({ choices, ids, min = 0, max = choices.length, pending, change }: {
  choices: [string, Choice][]; ids: string[]; min?: number; max?: number; pending: boolean; change: (ids: string[]) => void
}) {
  const { t } = useTranslation()
  const byID = new Map(choices)
  const unused = choices.filter(([id]) => !ids.includes(id))
  function move(index: number, delta: number) {
    const target = index + delta
    if (pending || target < 0 || target >= ids.length) return
    const next = [...ids]
    next[index] = ids[target]
    next[target] = ids[index]
    change(next)
  }
  return <>
    <ul className="ranked-list">
      {ids.map((id, index) => {
        const item = byID.get(id)
        if (!item) return null
        const Icon = item.icon
        const name = t(item.label)
        return <li className="journal-row" key={id}>
          <div className="row-copy person"><Icon aria-hidden="true" size={18} /><span>{name}</span></div>
          <div className="preference-order">
            <button type="button" className="icon-button" aria-label={t('appearance.up', { name })} aria-disabled={pending || index === 0}
              onClick={() => move(index, -1)}><ArrowUp aria-hidden="true" /></button>
            <button type="button" className="icon-button" aria-label={t('appearance.down', { name })} aria-disabled={pending || index === ids.length - 1}
              onClick={() => move(index, 1)}><ArrowDown aria-hidden="true" /></button>
            <button type="button" className="icon-button" aria-label={t('appearance.remove', { name })} disabled={pending || ids.length <= min}
              onClick={() => change(ids.filter(item => item !== id))}><X aria-hidden="true" /></button>
          </div>
        </li>
      })}
    </ul>
    {unused.length > 0 && <>
      <h3>{t('appearance.available')}</h3>
      <ul className="ranked-list">{unused.map(([id, item]) => {
        const Icon = item.icon
        const name = t(item.label)
        return <li className="journal-row" key={id}>
          <div className="row-copy person"><Icon aria-hidden="true" size={18} /><span>{name}</span></div>
          <button type="button" className="icon-button" disabled={pending || ids.length >= max}
            aria-label={t('appearance.add', { name })} onClick={() => change([...ids, id])}><Plus aria-hidden="true" /></button>
        </li>
      })}</ul>
    </>}
  </>
}
