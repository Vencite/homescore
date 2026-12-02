import { Maintenance } from './Maintenance'
import { maintenanceTabs } from './maintenanceTabs'
import { IntegrationTokens } from './IntegrationTokens'
import { useState, type FormEvent } from 'react'
import { KeyRound, DoorOpen, Users, SlidersHorizontal, ListChecks, Tag, ChevronRight } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '../../lib/api'
import { accountInput, addMember, type AuthUser } from '../../lib/homescore'
import { taskLogsKeys } from '../../lib/taskLogs'
import { HouseholdPreferences } from './HouseholdPreferences'
import { MemberAccess } from './MemberAccess'
import { AccountFields } from '../auth/AccountFields'

export function SettingsTiles({
  path,
  onNavigate,
  householdName,
  user,
  onProfileSaved,
  onLogout,
}: {
  path: string
  onNavigate: (path: string) => void
  householdName: string
  user: AuthUser
  onProfileSaved: () => Promise<void>
  onLogout: () => void
}) {
  if (path === '/ustawienia/uzytkownicy')
    return <MemberAccess user={user} onSession={onProfileSaved} addForm={<MemberForm />} />
  if (path === '/ustawienia/punktacja')
    return (
      <div className="card settings-page">
        <HouseholdPreferences owner={user.role === 'owner'} />
      </div>
    )
  if (path === '/ustawienia/api') return <IntegrationTokens />
  const isOwner = user.role === 'owner'
  if (maintenanceTabs.some((tab) => tab.path === path)) {
    return isOwner ? <Maintenance path={path} onNavigate={onNavigate} /> : <p role="alert">Ta strona wymaga konta administratora.</p>
  }
  const groups = [
    {
      name: 'Gospodarstwo',
      rows: [
        { label: 'Użytkownicy', icon: Users, path: '/ustawienia/uzytkownicy' },
        { label: 'Punktacja', icon: SlidersHorizontal, path: '/ustawienia/punktacja' },
        { label: 'API i integracje', icon: KeyRound, path: '/ustawienia/api' },
      ],
    },
    ...(isOwner ? [{ name: 'Administracja', rows: maintenanceTabs }] : []),
    {
      name: 'Katalog',
      rows: [
        { label: 'Zadania', icon: ListChecks, path: '/zadania' },
        { label: 'Pomieszczenia', icon: DoorOpen, path: '/ustawienia/pomieszczenia' },
        { label: 'Kategorie', icon: Tag, path: '/ustawienia/kategorie' },
      ],
    },
  ]
  return (
    <div className="settings-index">
      {groups.map((group) => (
        <section key={group.name}>
          <header className="section-head">
            <h2>{group.name}</h2>
            {group.name === 'Gospodarstwo' && <small>{householdName}</small>}
          </header>
          <div className="settings-links">
            {group.rows.map(({ label, icon: Icon, path: target }) => (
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
                <Icon />
                <strong>{label}</strong>
                <ChevronRight />
              </a>
            ))}
          </div>
        </section>
      ))}
      <button className="logout" onClick={onLogout}>
        Wyloguj się
      </button>
    </div>
  )
}

function MemberForm() {
  const queryClient = useQueryClient()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setError('')
    setPending(true)
    try {
      await addMember(accountInput(new FormData(form)))
      form.reset()
      await queryClient.invalidateQueries({ queryKey: taskLogsKeys.members('home') })
    } catch (error) {
      setError(errorMessage(error, 'Nie udało się dodać domownika.'))
    } finally {
      setPending(false)
    }
  }

  return (
    <form className="profile-form" onSubmit={submit}>
      <AccountFields />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="primary-button" disabled={pending} type="submit">
        {pending ? 'Dodawanie…' : 'Dodaj domownika'}
      </button>
    </form>
  )
}
