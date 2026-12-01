import { useState, type ComponentType, type FormEvent } from 'react'
import { DoorOpen, Home, ListChecks, Tag, ChevronRight, type LucideProps } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { UserAvatar } from '../../components/UserAvatar'
import { errorMessage } from '../../lib/api'
import { accountInput, addMember, updateUserProfile, type AuthUser } from '../../lib/homescore'
import { taskLogsKeys, useHouseholdMembers } from '../../lib/taskLogs'
import { AccountFields } from '../auth/AccountFields'

export function SettingsTiles({
  onNavigate,
  householdName,
  user,
  onProfileSaved,
  onLogout,
}: {
  onNavigate: (path: string) => void
  onLogout: () => void
  householdName: string
  user: AuthUser
  onProfileSaved: () => Promise<void>
}) {
  const members = useHouseholdMembers('home')
  const tiles: Array<{
    key: string
    name: string
    path?: string
    icon: ComponentType<LucideProps>
  }> = [
    {
      key: 'tasks',
      name: 'Katalog zadań',
      path: '/zadania',
      icon: ListChecks,
    },
    {
      key: 'rooms',
      name: 'Pomieszczenia',
      path: '/ustawienia/pomieszczenia',
      icon: DoorOpen,
    },
    {
      key: 'categories',
      name: 'Kategorie',
      path: '/ustawienia/kategorie',
      icon: Tag,
    },
  ]

  return (
    <div className="settings-tiles">
      <ProfileTile user={user} onProfileSaved={onProfileSaved} />
      <article className="settings-tile is-info">
        <header className="person"><Home aria-hidden="true"/><div><h2>Gospodarstwo</h2><p>{householdName}</p></div></header>
        {members.isError && <p className="form-error">Nie udało się pobrać domowników.</p>}
        {members.data?.length ? (
          <ul className="task-meta" aria-label="Domownicy">
            {members.data.map(({ id, expand }) => (
              <li key={id} className="person"><UserAvatar user={expand?.user}/>{expand?.user?.name || expand?.user?.email}</li>
            ))}
          </ul>
        ) : null}
        {user.role === 'owner' && members.data?.length === 1 && <MemberForm />}
      </article>
      <section className="card"><h2>Konfiguracja katalogu</h2>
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
            <ChevronRight aria-hidden="true"/>
          </button>
        )
      })}
      </section>
      <button className="logout" onClick={onLogout}>Wyloguj się</button>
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
  const queryClient = useQueryClient()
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
      await updateUserProfile({ name: name.trim(), avatar: avatarFile })
      void queryClient.invalidateQueries({ queryKey: taskLogsKeys.all })
      await onProfileSaved()
      setAvatarFile(null)
      setFileInputKey((key) => key + 1)
    } catch (err) {
      setError(errorMessage(err, 'Nie udało się zapisać profilu.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <article className="settings-tile is-info">
      <header className="person"><UserAvatar user={user}/><div><h2>{user.name || user.email}</h2><p>Moje konto</p></div></header>
      <details><summary>Edytuj profil</summary>
      <form className="profile-form" onSubmit={handleSubmit}>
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
      </form></details>
    </article>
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
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button" disabled={pending} type="submit">
        {pending ? 'Dodawanie…' : 'Dodaj domownika'}
      </button>
    </form>
  )
}
