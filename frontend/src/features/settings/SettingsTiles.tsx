import { useState, type ComponentType, type FormEvent } from 'react'
import { DoorOpen, Home, ListChecks, Tag, UserCircle2, type LucideProps } from 'lucide-react'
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
}: {
  onNavigate: (path: string) => void
  householdName: string
  user: AuthUser
  onProfileSaved: () => Promise<void>
}) {
  const members = useHouseholdMembers('home')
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
          {householdName}
        </span>
        {members.isError && <p className="form-error">Nie udało się pobrać domowników.</p>}
        {members.data?.length ? (
          <ul className="task-meta" aria-label="Domownicy">
            {members.data.map(({ id, expand }) => (
              <li key={id}>{expand?.user?.name || expand?.user?.email}</li>
            ))}
          </ul>
        ) : null}
        {user.role === 'owner' && members.data?.length === 1 && <MemberForm />}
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
