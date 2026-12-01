import { useState, type FormEvent, type ReactNode } from 'react'
import { errorMessage } from '../../lib/api'
import { accountInput, login, setup } from '../../lib/homescore'
import { AccountFields } from './AccountFields'

export function LoginScreen({ onLoggedIn }: { onLoggedIn: () => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      await login(email, password, remember)
      await onLoggedIn()
    } catch (error) {
      setError(errorMessage(error, 'Nie udało się zalogować.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthShell
      title="Zaloguj się"
      summary=""
    >
      <form className="auth-form" onSubmit={handleSubmit}>
        <label>
          Email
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
          Hasło
          <input
            autoComplete="current-password"
            name="password"
            required
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="checkbox-field">
          <input
            checked={remember}
            type="checkbox"
            onChange={(event) => setRemember(event.target.checked)}
          />
          Zapamiętaj logowanie
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <button className="primary-button" disabled={isSubmitting} type="submit">
          {isSubmitting ? 'Logowanie...' : 'Zaloguj'}
        </button>
      </form>
    </AuthShell>
  )
}

export function SetupScreen({ onCreated }: { onCreated: () => Promise<void> }) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      await setup({ ...accountInput(form), household: String(form.get('household') ?? '') })
      await onCreated()
    } catch (error) {
      setError(errorMessage(error, 'Nie udało się utworzyć gospodarstwa.'))
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthShell title="Skonfiguruj HomeScore" summary="Utwórz gospodarstwo i konto administratora.">
      <form className="auth-form" onSubmit={submit}>
        <label>
          Nazwa gospodarstwa
          <input autoComplete="organization" name="household" required defaultValue="Dom" maxLength={120} />
        </label>
        <AccountFields />
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" disabled={pending} type="submit">
          {pending ? 'Tworzenie…' : 'Utwórz gospodarstwo'}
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
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <BrandLockup />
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
