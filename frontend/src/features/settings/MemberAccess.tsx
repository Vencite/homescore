import { useToast } from '../../lib/toast'
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import { MoreHorizontal, UserPlus, Users } from 'lucide-react'
import { AnchoredPopover } from '../../components/ui/AnchoredPopover'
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
  onAdd,
}: {
  user: AuthUser
  onSession: () => Promise<void>
  onAdd: () => void
}) {
  const { t } = useTranslation()
  const notify = useToast()
  const members = useHouseholdMembers('home')
  const cache = useQueryClient()
  const [action, setAction] = useState<{
    target: AuthUser
    mode: 'password' | 'remove' | 'avatar'
  } | null>(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  function open(target: AuthUser, mode: 'password' | 'remove' | 'avatar') {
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
      if (action.mode === 'remove') await api(path, 'DELETE')
      if (action.mode === 'password')
        await api(path + '/password', 'PUT', { password: String(form.get('password')) })
      if (action.mode === 'avatar') {
        form.set('name', action.target.name || action.target.email)
        await api(path + '/profile', 'PATCH', form)
      }
      await cache.invalidateQueries({ queryKey: ['taskLogs'] })
      setAction(null)
      void cache.invalidateQueries({ queryKey: ['statistics'] })
      notify({ text:
        action.mode === 'remove'
          ? t('members.removed')
          : action.mode === 'password'
            ? t('members.passwordChanged')
            : t('members.profileSaved') })
      if (action.target.id === user.id) await onSession()
    } catch (err) {
      setError(errorMessage(err, t('members.saveFailed')))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card member-list">
      <header className="section-head">
        <h2><Users aria-hidden="true" />{t('members.count', { count: members.data?.length ?? 0 })}</h2>
        {user.role === 'owner' && <button className="primary-button" onClick={onAdd}><UserPlus aria-hidden="true" />{t('members.add')}</button>}
      </header>
      {members.isError && <p role="alert">{t('members.loadFailed')}</p>}
      <ul>
      {members.data?.map((m) => {
        const target = m.expand?.user
        if (!target) return null
        return (
          <li key={m.id} className="journal-row member-row">
            <UserAvatar user={target} />
            <div className="row-copy">
              <h3>{target.name}
                <span className={m.role === 'owner' ? 'badge badge-accent' : 'badge'}>{m.role === 'owner' ? t('common.administrator') : t('common.member')}</span>
                {target.id === user.id && <span className="badge">{t('members.you')}</span>}</h3>
              <p>{target.email}</p>
            </div>
            {(user.role === 'owner' || target.id === user.id) && (
                <AnchoredPopover trigger={<MoreHorizontal />} label={t('members.manage')} iconOnly>
                  {(close) => (
                    <>
                      {target.id === user.id && <button onClick={() => { close(); setEditingProfile(true) }}>{t('members.edit')}</button>}
                      {user.role === 'owner' && target.id !== user.id && <button onClick={() => { close(); open(target, 'avatar') }}>{t('members.avatar')}</button>}
                      {user.role === 'owner' && <button onClick={() => { close(); open(target, 'password') }}>{t('members.setPassword')}</button>}
                      {user.role === 'owner' && m.role !== 'owner' && <button className="menu-danger" onClick={() => { close(); open(target, 'remove') }}>{t('members.remove')}</button>}
                    </>
                  )}
                </AnchoredPopover>
            )}
          </li>
        )
      })}
      </ul>
      {editingProfile && <ProfileDialog user={user} onClose={() => setEditingProfile(false)} onSaved={onSession} />}
      {action && (
        <Dialog
          title={
            action.mode === 'remove'
              ? t('members.confirmRemove')
              : action.mode === 'password'
                ? t('members.setPassword')
                : t('members.avatar')
          }
          dirty={dirty}
          pending={busy}
          onClose={() => setAction(null)}
        >
          <form className="sheet-body" onSubmit={submit} onChange={() => setDirty(true)}>
            <strong>{action.target.name}</strong>
            {action.mode === 'remove' ? (
              <p>{t('members.removeSummary')}</p>
            ) : action.mode === 'password' ? (
              <>
                <label>
                  {t('members.newPassword')}
                  <input
                    type="password"
                    autoComplete="new-password"
                    name="password"
                    minLength={12}
                    required
                  />
                </label>
                <small>{t('members.passwordHint')}</small>
              </>
            ) : (
              <label>
                {t('members.avatarFile')}
                <input
                  name="avatar"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  required
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className={action.mode === 'remove' ? 'danger' : 'primary-button'} disabled={busy}>
              {busy ? t('common.saving') : action.mode === 'remove' ? t('members.removeAccess') : t('common.save')}
            </button>
          </form>
        </Dialog>
      )}
    </section>
  )
}

/** Edits the signed-in user's own name and avatar; shared by Settings and the member list. */
export function ProfileDialog({ user, onClose, onSaved }: { user: AuthUser; onClose: () => void; onSaved: () => Promise<void> }) {
  const { t } = useTranslation()
  const notify = useToast()
  const cache = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const file = form.get('avatar') as File | null
      await updateUserProfile({ name: String(form.get('name') ?? ''), avatar: file?.size ? file : null })
      await cache.invalidateQueries({ queryKey: ['taskLogs'] })
      notify({ text: t('members.profileSaved') })
      await onSaved()
      onClose()
    } catch (err) {
      setError(errorMessage(err, t('members.saveFailed')))
    } finally {
      setBusy(false)
    }
  }
  return <Dialog title={t('members.myAccount')} dirty={dirty} pending={busy} onClose={onClose}>
    <form className="sheet-body" onSubmit={submit} onChange={() => setDirty(true)}>
      <label>{t('common.firstName')}<input name="name" autoComplete="name" maxLength={120} required defaultValue={user.name} /></label>
      <label>{t('members.avatarFile')}<input name="avatar" type="file" accept="image/png,image/jpeg,image/webp" /></label>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="sheet-actions">
        <button type="button" onClick={onClose}>{t('common.cancel')}</button>
        <button className="primary-button" disabled={busy}>{busy ? t('common.saving') : t('common.save')}</button>
      </div>
    </form>
  </Dialog>
}
