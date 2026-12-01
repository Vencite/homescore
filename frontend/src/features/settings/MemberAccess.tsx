import { useState, type FormEvent } from 'react'
import { Dialog } from '../../components/ui/Dialog'
import { UserAvatar } from '../../components/UserAvatar'
import type { AuthUser } from '../../lib/homescore'
import { updateUserProfile } from '../../lib/homescore'
import { api, errorMessage } from '../../lib/api'
import { useQueryClient } from '@tanstack/react-query'
import { useHouseholdMembers } from '../../lib/taskLogs'

export function MemberAccess({
  user,
  onSession,
  addForm,
}: {
  user: AuthUser
  onSession: () => Promise<void>
  addForm: React.ReactNode
}) {
  const members = useHouseholdMembers('home')
  const cache = useQueryClient()
  const [action, setAction] = useState<{
    target: AuthUser
    mode: 'password' | 'remove' | 'avatar' | 'profile'
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  function open(target: AuthUser, mode: 'password' | 'remove' | 'avatar' | 'profile') {
    setError('')
    setDirty(false)
    setAction({ target, mode })
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!action || busy) return
    const form = new FormData(event.currentTarget)
    const path = '/members/' + encodeURIComponent(action.target.id)
    setBusy(true)
    setError('')
    try {
      if (action.mode === 'profile') {
        const file = form.get('avatar') as File | null
        await updateUserProfile({ name: String(form.get('name') ?? ''), avatar: file?.size ? file : null })
      }
      if (action.mode === 'remove') await api(path, 'DELETE')
      if (action.mode === 'password')
        await api(path + '/password', 'PUT', { password: String(form.get('password')) })
      if (action.mode === 'avatar') {
        form.set('name', action.target.name || action.target.email)
        await api(path + '/profile', 'PATCH', form)
      }
      await cache.invalidateQueries({ queryKey: ['taskLogs'] })
      setAction(null)
      setNotice(
        action.mode === 'remove'
          ? 'Usunięto dostęp domownika.'
          : action.mode === 'password'
            ? 'Zmieniono hasło i zakończono sesje użytkownika.'
            : 'Zapisano profil.',
      )
      if (action.target.id === user.id) await onSession()
    } catch (err) {
      setError(errorMessage(err, 'Nie udało się zapisać zmiany.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card settings-page">
      {members.isError && <p role="alert">Nie udało się pobrać użytkowników.</p>}
      {members.data?.map((m) => {
        const target = m.expand?.user
        if (!target) return null
        return (
          <div key={m.id} className="member-row">
            <div className="person">
              <UserAvatar user={target} />
              <div>
                <h3>{target.name}</h3>
                <small>
                  {m.role === 'owner' ? 'Administrator' : 'Domownik'} · {target.email}
                </small>
              </div>
            </div>
            {(user.role === 'owner' || target.id === user.id) && (
              <details>
                <summary>{target.id === user.id ? 'Moje konto' : 'Zarządzaj kontem'}</summary>
                <div className="ref-links">
                  {target.id === user.id ? (
                    <button onClick={() => open(target, 'profile')}>Zmień imię lub awatar</button>
                  ) : (
                    <button onClick={() => open(target, 'avatar')}>Zmień awatar</button>
                  )}
                  {user.role === 'owner' && (
                    <button onClick={() => open(target, 'password')}>Ustaw nowe hasło</button>
                  )}
                  {user.role === 'owner' && m.role !== 'owner' && (
                    <button onClick={() => open(target, 'remove')}>Usuń użytkownika</button>
                  )}
                </div>
              </details>
            )}
          </div>
        )
      })}
      {user.role === 'owner' && members.data?.length === 1 && (
        <details>
          <summary>Dodaj użytkownika</summary>
          {addForm}
        </details>
      )}
      {notice && <p role="status">{notice}</p>}
      {action && (
        <Dialog
          title={
            action.mode === 'remove'
              ? 'Usunąć użytkownika?'
              : action.mode === 'password'
                ? 'Ustaw nowe hasło'
                : action.mode === 'profile'
                  ? 'Moje konto'
                  : 'Zmień awatar'
          }
          dirty={dirty}
          pending={busy}
          onClose={() => setAction(null)}
        >
          <form className="sheet-body" onSubmit={submit} onChange={() => setDirty(true)}>
            {action.mode === 'profile' ? (
              <label>
                Imię
                <input
                  name="name"
                  autoComplete="name"
                  maxLength={120}
                  required
                  defaultValue={action.target.name}
                />
              </label>
            ) : (
              <strong>{action.target.name}</strong>
            )}
            {action.mode === 'remove' ? (
              <p>Domownik straci dostęp do aplikacji. Jego wykonania pozostaną w historii.</p>
            ) : action.mode === 'password' ? (
              <>
                <label>
                  Nowe hasło
                  <input
                    type="password"
                    autoComplete="new-password"
                    name="password"
                    minLength={12}
                    required
                  />
                </label>
                <small>Minimum 12 znaków. Po zmianie trzeba zalogować się ponownie.</small>
              </>
            ) : (
              <label>
                Plik awatara
                <input
                  name="avatar"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  required={action.mode !== 'profile'}
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className={action.mode === 'remove' ? 'danger' : 'primary-button'} disabled={busy}>
              {busy ? 'Zapisywanie…' : action.mode === 'remove' ? 'Usuń dostęp' : 'Zapisz'}
            </button>
          </form>
        </Dialog>
      )}
    </section>
  )
}
