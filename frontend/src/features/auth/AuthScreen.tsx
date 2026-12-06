import { useTranslation } from 'react-i18next'
import { LanguageSelect } from '../../locales/LanguageSelect'
import { accountLanguage, guestLanguageKey } from '../../locales/language'
import { useState, type FormEvent, type ReactNode } from 'react'
import { errorMessage } from '../../lib/api'
import { accountInput, login, setup } from '../../lib/homescore'
import { AccountFields } from './AccountFields'

export function LoginScreen({ onLoggedIn }: { onLoggedIn: () => Promise<void> }) {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState<{ value: unknown } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)

    try {
      await login(email, password, remember)
      await onLoggedIn()
    } catch (error) {
      setError({ value: error })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthShell
      title={t('auth.signIn')}
      summary=""
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <label>
          {t('common.email')}
          <input
            autoComplete="email"
            inputMode="email"
            name="email"
            required
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          {t('auth.password')}
          <input
            autoComplete="current-password"
            name="password"
            required
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button type="button" aria-pressed={showPassword} onClick={() => setShowPassword((shown) => !shown)}>
          {t(showPassword ? 'mail.hide' : 'mail.show')}
        </button>
        <label className="checkbox-field">
          <input
            checked={remember}
            type="checkbox"
            onChange={(event) => setRemember(event.target.checked)}
          />
          {t('auth.remember')}
        </label>
        {error ? <p className="form-error" role="alert">{errorMessage(error.value, t('auth.loginFailed'))}</p> : null}
        <button className="primary-button" disabled={isSubmitting} type="submit">
          {isSubmitting ? t('auth.signingIn') : t('auth.signIn')}
        </button>
        <a href="/password-reset?request">{t('mail.forgot')}</a>
      </form>
    </AuthShell>
  )
}

export function SetupScreen({ onCreated, currencies }: { onCreated: () => Promise<void>; currencies: Record<string, number> }) {
  const { t, i18n } = useTranslation()
  const [error, setError] = useState<{ value: unknown } | null>(null)
  const [householdName, setHouseholdName] = useState<string | null>(null)
  const [currency, setCurrency] = useState<string>()
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError(null)
    try {
      await setup({ ...accountInput(form), household: String(form.get('household') ?? ''), locale: accountLanguage(i18n.language, undefined), expense_currency: String(form.get('expense_currency') ?? 'PLN') })
      await onCreated()
    } catch (error) {
      setError({ value: error })
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthShell title={t('auth.setupTitle')} summary={t('auth.setupSummary')}>
      <form className="auth-form" onSubmit={submit}>
        <label>
          {t('auth.householdName')}
          <input autoComplete="organization" name="household" required value={householdName ?? t('auth.householdPlaceholder')}
            onChange={(event) => setHouseholdName(event.target.value)} maxLength={120} />
        </label>
        <label>{t('expense.currency')}
          <select name="expense_currency" value={currency ?? (i18n.language === 'pl' ? 'PLN' : currencies.EUR !== undefined ? 'EUR' : 'PLN')} onChange={event => setCurrency(event.target.value)}>
            {Object.keys(currencies).sort().map(code => <option key={code}>{code}</option>)}
          </select>
        </label>
        <AccountFields />
        {error && <p className="form-error" role="alert">{errorMessage(error.value, t('auth.setupFailed'))}</p>}
        <button className="primary-button" disabled={pending} type="submit">
          {pending ? t('auth.creating') : t('auth.create')}
        </button>
      </form>
    </AuthShell>
  )
}

export function AuthShell({
  title,
  summary,
  children,
}: {
  title: string
  summary: string
  children?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <BrandLockup />
        <LanguageSelect label={t('common.language')} value={accountLanguage(i18n.language, undefined)} onChange={(locale) => {
          localStorage.setItem(guestLanguageKey, locale)
          void i18n.changeLanguage(locale)
        }} />
        <div>
          <h1>{title}</h1>
          {summary ? <p>{summary}</p> : null}
        </div>
        {children}
      </section>
    </main>
  )
}

export function BrandLockup() {
  return (
    <div className="brand-lockup">
      <img alt="HomeScore" src="/brand/homescore_logo_horizontal.svg" />
    </div>
  )
}
