import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api, errorMessage, setApiUser } from '../../lib/api'
import { AuthShell } from './AuthScreen'

const resetPage = window.location.pathname === '/password-reset'
const token = resetPage ? new URLSearchParams(window.location.hash.slice(1)).get('token') : null
if (resetPage && window.location.hash) history.replaceState(null, '', location.pathname + location.search)

export function PasswordReset() {
  const { t } = useTranslation()
  const requesting = new URLSearchParams(location.search).has('request')
  const [shown, setShown] = useState(false)
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password') ?? '')
    if (!requesting && password !== form.get('confirmation')) {
      setError(t('mail.passwordMismatch'))
      return
    }
    setError('')
    setPending(true)
    try {
      if (requesting) {
        await api('/password-reset/request', 'POST', { email: form.get('email') }, '')
        setSent(true)
      } else {
        await api('/password-reset/confirm', 'POST', { token, password }, '')
        setApiUser(undefined)
        location.replace('/')
      }
    } catch (failure) {
      setError(errorMessage(failure, t('mail.failure')))
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthShell title={t(requesting ? 'mail.recover' : 'mail.newPassword')} summary="">
      {sent ? <p role="status">{t('mail.requested')}</p> : (requesting || token) && (
        <form className="auth-form" onSubmit={submit}>
          {requesting ? (
            <label>{t('common.email')}<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          ) : (
            <>
              <label>{t('common.passwordHint')}<input name="password" type={shown ? 'text' : 'password'} autoComplete="new-password" minLength={12} required /></label>
              <label>{t('mail.confirmPassword')}<input name="confirmation" type={shown ? 'text' : 'password'} autoComplete="new-password" minLength={12} required /></label>
              <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)}>{t(shown ? 'mail.hide' : 'mail.show')}</button>
            </>
          )}
          <button type="submit" className="primary-button" disabled={pending}>
            {t(pending ? 'common.loading' : requesting ? 'mail.requestLink' : 'mail.newPassword')}
          </button>
        </form>
      )}
      {(error || (!requesting && !token)) && <p role="alert" className="form-error">{error || t('errors.invalid_reset_token')}</p>}
      {!requesting && <a href="/password-reset?request">{t('mail.requestLink')}</a>}
      <a href="/">{t('mail.backToSignIn')}</a>
    </AuthShell>
  )
}
