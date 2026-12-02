import { useToast } from '../../lib/toast'
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import { MoreHorizontal } from 'lucide-react'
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
    mode: 'password' | 'remove' | 'avatar' | 'profile'
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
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
    <section className="card settings-page">
      {user.role === 'owner' && <div><button className="primary-button" onClick={onAdd}>{t('members.add')}</button></div>}
      {members.isError && <p role="alert">{t('members.loadFailed')}</p>}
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
                  {m.role === 'owner' ? t('common.administrator') : t('common.member')} · {target.email}
                </small>
              </div>
            </div>
            <div className="task-actions">
              {target.id === user.id && <button onClick={() => open(target, 'profile')}>{t('members.edit')}</button>}
              {user.role === 'owner' && (
                <AnchoredPopover trigger={<MoreHorizontal />} label={t('members.manage')} iconOnly>
                  {(close) => (
                    <>
                      {target.id !== user.id && <button onClick={() => { close(); open(target, 'avatar') }}>{t('members.avatar')}</button>}
                      <button onClick={() => { close(); open(target, 'password') }}>{t('members.setPassword')}</button>
                      {m.role !== 'owner' && <button onClick={() => { close(); open(target, 'remove') }}>{t('members.remove')}</button>}
                    </>
                  )}
                </AnchoredPopover>
              )}
            </div>
          </div>
        )
      })}
      {action && (
        <Dialog
          title={
            action.mode === 'remove'
              ? t('members.confirmRemove')
              : action.mode === 'password'
                ? t('members.setPassword')
                : action.mode === 'profile'
                  ? t('members.myAccount')
                  : t('members.avatar')
          }
          dirty={dirty}
          pending={busy}
          onClose={() => setAction(null)}
        >
          <form className="sheet-body" onSubmit={submit} onChange={() => setDirty(true)}>
            {action.mode === 'profile' ? (
              <label>
                {t('common.firstName')}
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
                  required={action.mode !== 'profile'}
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
