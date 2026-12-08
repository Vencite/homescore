import { CatalogueAdministration } from './CatalogueAdministration'
import { catalogueAdmin } from './maintenanceTabs'
import { useToast } from '../../lib/toast'
import { useTranslation } from 'react-i18next'
import { LanguageSelect } from '../../locales/LanguageSelect'
import type { Language } from '../../locales/language'
import { api } from '../../lib/api'
import { Maintenance } from './Maintenance'
import { MailSettings } from './MailSettings'
import { maintenanceTabs } from './maintenanceTabs'
import { IntegrationTokens } from './IntegrationTokens'
import { useState, type FormEvent } from 'react'
import { KeyRound, DoorOpen, Users, SlidersHorizontal, PanelsTopLeft, Tag, Mail, Languages, ChevronRight, ChartNoAxesCombined, LogOut } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '../../lib/api'
import { accountInput, addMember, type AuthUser } from '../../lib/homescore'
import { taskLogsKeys } from '../../lib/taskLogs'
import { HouseholdPreferences } from './HouseholdPreferences'
import { Dialog } from '../../components/ui/Dialog'
import { MemberAccess, ProfileDialog } from './MemberAccess'
import { UserAvatar } from '../../components/UserAvatar'
import { Workload } from './Workload'
import { appearancePath } from '../appearance/modules'
import { AccountFields } from '../auth/AccountFields'

export function SettingsTiles({
  path,
  onNavigate,
  householdName,
  householdLocale,
  user,
  onProfileSaved,
  onLogout,
}: {
  path: string
  onNavigate: (path: string) => void
  householdName: string
  householdLocale: Language
  user: AuthUser
  onProfileSaved: () => Promise<void>
  onLogout: () => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  if (path === '/ustawienia/uzytkownicy')
    return <MembersPage user={user} onSession={onProfileSaved} />
  if (path === '/ustawienia/bilans' || path === '/ustawienia/bilans/punktacja')
    return <Workload scoring={path.endsWith('/punktacja')} owner={user.role === 'owner'} onNavigate={onNavigate} />
  if (path === '/ustawienia/punktacja')
    return (
      <div className="card settings-page">
        <HouseholdPreferences owner={user.role === 'owner'} />
        {user.role === 'owner' && <a className="nav-link" href="/ustawienia/bilans/punktacja">{t('workload.calibrate')}</a>}
      </div>
    )
  if (path === '/ustawienia/api') return <IntegrationTokens />
  const isOwner = user.role === 'owner'
  if (path === '/ustawienia/poczta') return isOwner ? <MailSettings user={user} /> : <p role="alert">{t('settings.ownerRequired')}</p>
  if (path === '/ustawienia/jezyk') {
    return (
      <div className="settings-index">
        <LanguagePreference label={t('settings.profileLanguage')} value={user.locale ?? ''} inherit
          actor={user.id} path="/profile/locale" onSaved={onProfileSaved} />
        {isOwner && <LanguagePreference label={t('settings.householdLanguage')} value={householdLocale}
          actor={user.id} path="/household/preferences" onSaved={onProfileSaved} />}
      </div>
    )
  }
  if (path === catalogueAdmin.path) return isOwner ? <CatalogueAdministration /> : <p role="alert">{t('settings.ownerRequired')}</p>
  if (maintenanceTabs.some((tab) => tab.path === path)) {
    return isOwner ? <Maintenance path={path} onNavigate={onNavigate} /> : <p role="alert">{t('settings.ownerRequired')}</p>
  }
  const groups = [
    {
      id: 'account', name: t('settings.groupAccount'),
      rows: [
        { label: 'appearance.title', icon: PanelsTopLeft, path: appearancePath, hint: 'settings.hint.appearance' },
        { label: 'common.language', icon: Languages, path: '/ustawienia/jezyk', hint: 'settings.hint.language' },
      ],
    },
    {
      id: 'household', name: t('settings.household'),
      rows: [
        { label: 'common.members', icon: Users, path: '/ustawienia/uzytkownicy', hint: 'settings.hint.members' },
        { label: 'common.scoring', icon: SlidersHorizontal, path: '/ustawienia/punktacja', hint: 'settings.hint.scoring' },
        { label: 'workload.title', icon: ChartNoAxesCombined, path: '/ustawienia/bilans', hint: 'settings.hint.workload' },
        { label: 'common.rooms', icon: DoorOpen, path: '/ustawienia/pomieszczenia', hint: 'settings.hint.rooms' },
        { label: 'common.categories', icon: Tag, path: '/ustawienia/kategorie', hint: 'settings.hint.categories' },
      ],
    },
    {
      id: 'integrations', name: t('settings.groupIntegrations'),
      rows: [
        { label: 'common.integrations', icon: KeyRound, path: '/ustawienia/api', hint: 'settings.hint.api' },
        ...(isOwner ? [{ label: 'mail.title', icon: Mail, path: '/ustawienia/poczta', hint: 'settings.hint.mail' }] : []),
      ],
    },
    ...(isOwner ? [{
      id: 'admin', name: t('settings.administration'),
      rows: [
        ...maintenanceTabs.map(tab => ({ ...tab, hint: 'settings.hint.' + tab.path.split('/').pop() })),
        { ...catalogueAdmin, hint: 'settings.hint.catalogue' },
      ],
    }] : []),
  ]
  return (
    <div className="settings-index">
      <section className="card profile-card">
        <UserAvatar user={user} />
        <div className="row-copy">
          <h2>{user.name || user.email}</h2>
          <p>{user.email}</p>
          <p>{(isOwner ? t('common.administrator') : t('common.member')) + ' · ' + householdName}</p>
        </div>
        <div className="profile-actions">
          <button type="button" onClick={() => setEditing(true)}>{t('settings.editProfile')}</button>
          <button type="button" className="link" onClick={onLogout}><LogOut aria-hidden="true" />{t('settings.signOut')}</button>
        </div>
      </section>
      {editing && <ProfileDialog user={user} onClose={() => setEditing(false)} onSaved={onProfileSaved} />}
      {groups.map((group) => (
        <section key={group.id} aria-labelledby={'settings-' + group.id}>
          <h2 className="settings-group-title" id={'settings-' + group.id}>{group.name}</h2>
          <div className="settings-links">
            {group.rows.map(({ label, icon: Icon, path: target, hint }) => (
              <a
                href={target}
                key={target}
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault()
                    onNavigate(target)
                  }
                }}
              >
                <span className="settings-link-icon"><Icon /></span>
                <span className="row-copy"><strong>{t(label)}</strong><small>{t(hint)}</small></span>
                <ChevronRight />
              </a>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function MembersPage({ user, onSession }: { user: AuthUser; onSession: () => Promise<void> }) {
  const [adding, setAdding] = useState(false)
  return <>
    <MemberAccess user={user} onSession={onSession} onAdd={() => setAdding(true)} />
    {adding && <MemberForm onClose={() => setAdding(false)} />}
  </>
}

function MemberForm({ onClose }: { onClose: () => void }) {
  const notify = useToast()
  const [dirty, setDirty] = useState(false)
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    setError('')
    setPending(true)
    try {
      await addMember(accountInput(new FormData(form)))
      form.reset()
      await queryClient.invalidateQueries({ queryKey: taskLogsKeys.members('home') })
      void queryClient.invalidateQueries({ queryKey: ['statistics'] })
      notify({ text: t('members.added') })
      onClose()
    } catch (error) {
      setError(errorMessage(error, t('settings.addMemberFailed')))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog title={t('members.add')} dirty={dirty} pending={pending} onClose={onClose} fullScreen>
    <form className="sheet-body profile-form" onChange={() => setDirty(true)} onSubmit={submit}>
      <AccountFields />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="primary-button" disabled={pending} type="submit">
        {pending ? t('settings.addingMember') : t('settings.addMember')}
      </button>
    </form>
    </Dialog>
  )
}

function LanguagePreference({ label, value, inherit, actor, path, onSaved }: {
  label: string
  value: Language | ''
  inherit?: boolean
  actor: string
  path: string
  onSaved: () => Promise<void>
}) {
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const notify = useToast()

  async function save(locale: Language | '') {
    setPending(true)
    setError('')
    try {
      await api(path, 'PUT', { locale }, actor)
      await onSaved()
      notify({ text: t('settings.languageSaved') })
    } catch (error) {
      setError(errorMessage(error, t('settings.languageFailed')))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="card settings-page">
      <LanguageSelect label={label} value={value} inherit={inherit} disabled={pending}
        onChange={(locale) => void save(locale)} />
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}
