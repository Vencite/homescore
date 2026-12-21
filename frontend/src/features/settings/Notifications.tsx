import { NotificationTypes } from './NotificationTypes'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { BellRing } from 'lucide-react'
import { QueryState } from '../../components/ui/JournalRows'
import { SettingsRow } from '../../components/ui/SettingsRow'
import { errorMessage } from '../../lib/api'
import { disablePush, enablePush, pushState, type PushState } from '../../lib/push'

export function Notifications({ user }: { user: string }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const key = ['push', user]
  const state = useQuery({ queryKey: key, queryFn: () => pushState(user) })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function change(action: () => Promise<PushState>) {
    setBusy(true)
    setError('')
    try {
      cache.setQueryData(key, await action())
    } catch (failure) {
      setError(errorMessage(failure, t('push.failed')))
    } finally {
      setBusy(false)
    }
  }
  if (!state.data) return <QueryState failed={state.isError} retry={state.refetch} />
  const on = state.data === 'on'
  return <div className="settings-index"><div className="card settings-page">
    <SettingsRow icon={BellRing} title={t('push.device')} description={t('push.state.' + state.data)}>
      {(on || state.data === 'off') && <button type="button" className={on ? undefined : 'primary-button'} disabled={busy}
        onClick={() => void change(on ? async () => { await disablePush(user); return 'off' } : () => enablePush(user))}>
        {t(busy ? 'common.saving' : on ? 'push.disable' : 'push.enable')}
      </button>}
    </SettingsRow>
    {error && <p className="form-error" role="alert">{error}</p>}
    <p>{t('push.explanation')}</p>
  </div>
  <NotificationTypes user={user} /></div>
}
