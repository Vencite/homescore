import { useState, type FormEvent } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, errorMessage } from '../../lib/api'
import { Dialog } from '../../components/ui/Dialog'

type Token = { id: string; name: string; scopes: string[]; issued: string; expires: string | null }

const permissions = {
  'completions:write': 'Zapis, korekta i cofanie własnych wykonań',
  'catalog:write': 'Zmiany katalogu, kategorii i pomieszczeń',
  'goals:write': 'Zmiana celów tygodniowych',
}

export function IntegrationTokens() {
  const cache = useQueryClient()
  const tokens = useQuery({ queryKey: ['api-tokens'], queryFn: () => api<Token[]>('/tokens') })
  const [dialog, setDialog] = useState<'new' | Token | null>(null)
  const [raw, setRaw] = useState('')
  const [copied, setCopied] = useState(false)
  const change = useMutation({
    mutationFn: async (input: { name: string; scopes: string[]; expires?: string } | string) => {
      if (typeof input === 'string') {
        await api('/tokens/' + encodeURIComponent(input), 'DELETE')
        return ''
      }
      return (await api<Token & { token: string }>('/tokens', 'POST', input)).token
    },
    onSuccess: async (token) => {
      setDialog(null)
      setRaw(token)
      setCopied(false)
      await cache.invalidateQueries({ queryKey: ['api-tokens'] })
    },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (change.isPending) return
    const form = new FormData(event.currentTarget)
    const expires = String(form.get('expires') ?? '')
    change.mutate({
      name: String(form.get('name') ?? ''),
      scopes: form.getAll('scope').map(String),
      expires: expires ? new Date(expires).toISOString() : undefined,
    })
  }
  return (
    <section className="card settings-page">
      <p>
        Każdy token czyta wspólne dane w imieniu Twojego konta. Dodatkowe uprawnienia wybierasz przy
        tworzeniu.
      </p>
      <div>
        <button
          className="primary-button"
          onClick={() => {
            change.reset()
            setDialog('new')
          }}
        >
          Utwórz token
        </button>
      </div>
      {tokens.isError && (
        <p role="alert">
          Nie udało się pobrać tokenów. <button onClick={() => tokens.refetch()}>Ponów</button>
        </p>
      )}
      {tokens.data?.length === 0 && <p>Brak tokenów.</p>}
      {tokens.data?.map((token) => (
        <div className="member-row" key={token.id}>
          <strong>{token.name}</strong>
          <small>
            Odczyt
            {token.scopes
              .filter((scope) => scope !== 'read')
              .map((scope) => ' · ' + permissions[scope as keyof typeof permissions])}
          </small>
          <small>
            Utworzono {new Date(token.issued).toLocaleDateString('pl-PL')}
            {token.expires && ' · Wygasa ' + new Date(token.expires).toLocaleString('pl-PL')}
          </small>
          <div>
            <button
              onClick={() => {
                change.reset()
                setDialog(token)
              }}
            >
              Odwołaj token
            </button>
          </div>
        </div>
      ))}
      {dialog === 'new' && (
        <Dialog title="Utwórz token API" pending={change.isPending} onClose={() => setDialog(null)}>
          <form className="sheet-body" onSubmit={submit}>
            <label>
              Nazwa
              <input name="name" required maxLength={80} placeholder="np. Hermes" />
            </label>
            {Object.entries(permissions).map(([scope, label]) => (
              <label key={scope}>
                <input name="scope" type="checkbox" value={scope} />
                {label}
              </label>
            ))}
            <label>
              Wygasa (opcjonalnie)
              <input name="expires" type="datetime-local" />
            </label>
            {change.isError && (
              <p role="alert">{errorMessage(change.error, 'Nie udało się utworzyć tokenu.')}</p>
            )}
            <button className="primary-button" disabled={change.isPending}>
              Utwórz
            </button>
          </form>
        </Dialog>
      )}
      {dialog && dialog !== 'new' && (
        <Dialog
          title={'Odwołać token „' + dialog.name + '”?'}
          pending={change.isPending}
          onClose={() => setDialog(null)}
        >
          <div className="sheet-body">
            <p>Po odwołaniu integracja utraci dostęp przy użyciu tego tokenu.</p>
            {change.isError && (
              <p role="alert">{errorMessage(change.error, 'Nie udało się odwołać tokenu.')}</p>
            )}
            <button className="danger" disabled={change.isPending} onClick={() => change.mutate(dialog.id)}>
              Odwołaj
            </button>
          </div>
        </Dialog>
      )}
      {raw && (
        <Dialog
          title="Skopiuj token API"
          onClose={() => {
            setRaw('')
            change.reset()
          }}
        >
          <div className="sheet-body">
            <label>
              Sekret tokenu
              <input readOnly value={raw} onFocus={(event) => event.target.select()} />
            </label>
            <p>Sekret jest widoczny jednorazowo.</p>
            <div className="ref-links">
              {navigator.clipboard && (
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(raw)
                      setCopied(true)
                    } catch {
                      setCopied(false)
                    }
                  }}
                >
                  {copied ? 'Skopiowano' : 'Kopiuj'}
                </button>
              )}
              <button
                onClick={() => {
                  setRaw('')
                  change.reset()
                }}
              >
                Gotowe
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  )
}
