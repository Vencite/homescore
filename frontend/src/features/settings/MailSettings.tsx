import { Send } from 'lucide-react'
import { useToast } from '../../lib/toast'
import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { api, errorMessage } from '../../lib/api'
import type { AuthUser } from '../../lib/homescore'

type Settings = {
  enabled: boolean
  host: string
  port: number
  tls: string
  username: string
  from: string
  name: string
  baseUrl: string
  hasPassword: boolean
  configured: boolean
  lastTest: string
  testResult: string
}

export function MailSettings({ user }: { user: AuthUser }) {
  const { t, i18n } = useTranslation()
  const notify = useToast()
  const path = '/settings/mail'
  const settings = useQuery({ queryKey: ['mail-settings', user.id], queryFn: () => api<Settings>(path) })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>, test: boolean) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setPending(true)
    setError('')
    try {
      if (test) {
        await api(path + '/test', 'POST', { email: values.get('email') })
        notify({ text: t('mail.result.accepted') })
      } else {
        await api(path, 'PUT', {
          ...Object.fromEntries(values),
          enabled: values.has('enabled'),
          removePassword: values.has('removePassword'),
          port: Number(values.get('port')),
        })
        const password = form.elements.namedItem('password')
        if (password instanceof HTMLInputElement) password.value = ''
        const remove = form.elements.namedItem('removePassword')
        if (remove instanceof HTMLInputElement) remove.checked = false
        notify({ text: t('mail.saved') })
        setDirty(false)
      }
      await settings.refetch()
    } catch (failure) {
      setError(errorMessage(failure, t('mail.failure')))
    } finally {
      setPending(false)
    }
  }

  const config = settings.data
  if (!config) return <p role={settings.isError ? 'alert' : 'status'}>{t(settings.isError ? 'mail.failure' : 'common.loading')}</p>
  return (
    <section className="card settings-page">
      <p role="status">{t(config.configured ? 'mail.configured' : 'mail.disabled')}</p>
      <form className="profile-form" onChange={() => { setDirty(true) }} onSubmit={(event) => void submit(event, false)}>
        <label className="checkbox-field"><input type="checkbox" name="enabled" defaultChecked={config.enabled} />{t('mail.enabled')}</label>
        <label className="field">{t('mail.host')}<input name="host" defaultValue={config.host} maxLength={253} /></label>
        <label className="field">{t('mail.port')}<input name="port" type="number" min={1} max={65535} defaultValue={config.port} required /></label>
        <label className="field">{t('mail.tls')}<select name="tls" defaultValue={config.tls}><option value="starttls">{t('mail.starttls')}</option><option value="implicit">{t('mail.implicit')}</option></select></label>
        <label className="field">{t('mail.username')}<input name="username" defaultValue={config.username} maxLength={254} /></label>
        <label className="field">{t('mail.smtpPassword')}<input name="password" placeholder={config.hasPassword ? '******' : undefined} type="password" autoComplete="new-password" maxLength={1024} /></label>
        {config.hasPassword && <label className="checkbox-field"><input type="checkbox" name="removePassword" />{t('mail.removePassword')}</label>}
        <label className="field">{t('mail.from')}<input name="from" type="email" defaultValue={config.from} maxLength={254} /></label>
        <label className="field">{t('mail.sender')}<input name="name" defaultValue={config.name} maxLength={120} /></label>
        <label className="field">{t('mail.baseUrl')}<input name="baseUrl" type="url" defaultValue={config.baseUrl} maxLength={2048} /></label>
        <button type="submit" className="primary-button" disabled={pending}>{t('mail.save')}</button>
      </form>
      <h2><Send aria-hidden="true" />{t('mail.test')}</h2>
      {dirty && <p role="status">{t('mail.unsaved')}</p>}
      <form className="profile-form" onSubmit={(event) => void submit(event, true)}>
        <label className="field">{t('common.email')}<input name="email" type="email" defaultValue={user.email} maxLength={254} required /></label>
        <button type="submit" className="primary-button" disabled={pending || !config.configured || dirty}>{t('mail.sendTest')}</button>
      </form>
      {pending && <p role="status">{t('common.loading')}</p>}
      {config.lastTest && <p role="status">{new Date(config.lastTest).toLocaleString(i18n.language)} · {t('mail.result.' + config.testResult)}</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
    </section>
  )
}
