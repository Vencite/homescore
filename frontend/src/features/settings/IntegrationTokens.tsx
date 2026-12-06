import { useToast } from '../../lib/toast'
import { formattingLocale } from '../../locales/language'
import { useTranslation } from 'react-i18next'
import { useState, type FormEvent } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, errorMessage } from '../../lib/api'
import { Dialog } from '../../components/ui/Dialog'

type Token = { id: string; name: string; scopes: string[]; issued: string; expires: string | null }

const permissions = {
  'completions:write': 'tokens.completionScope',
  'catalog:write': 'tokens.catalogScope',
  'reminders:read': 'reminders.readScope',
  'reminders:write': 'reminders.writeScope',
  'expenses:read': 'expense.readScope',
  'expenses:write': 'expense.writeScope',
  'goals:write': 'tokens.goalsScope',
}

export function IntegrationTokens() {
  const { t } = useTranslation()
  const notify = useToast()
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
      notify({ text: t(token ? 'tokens.createdNotice' : 'tokens.revokedNotice') })
      setCopied(false)
      await cache.invalidateQueries({ queryKey: ['api-tokens'] })
    },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (change.isPending) return
    const form = new FormData(event.currentTarget)
    const expires = String(form.get('expires') ?? '')
    const scopes = form.getAll('scope').map(String)
    if (scopes.includes('expenses:write') && !scopes.includes('expenses:read')) scopes.push('expenses:read')
    change.mutate({
      name: String(form.get('name') ?? ''),
      scopes,
      expires: expires ? new Date(expires).toISOString() : undefined,
    })
  }
  return (
    <section className="card settings-page">
      <p>
        {t('tokens.explanation')}
      </p>
      <div>
        <button
          className="primary-button"
          onClick={() => {
            change.reset()
            setDialog('new')
          }}
        >
          {t('tokens.create')}
        </button>
      </div>
      {tokens.isError && (
        <p role="alert">
          {t('tokens.loadFailed')}{' '} <button onClick={() => tokens.refetch()}>{t('common.retryShort')}</button>
        </p>
      )}
      {tokens.data?.length === 0 && <p>{t('tokens.empty')}</p>}
      {tokens.data?.map((token) => (
        <div className="member-row" key={token.id}>
          <strong>{token.name}</strong>
          <small>
            {t('tokens.read')}
            {token.scopes
              .filter((scope) => scope !== 'read')
              .map((scope) => ' · ' + t(permissions[scope as keyof typeof permissions] ?? scope))}
          </small>
          <small>
            {t('tokens.created')}{' '} {new Date(token.issued).toLocaleDateString(formattingLocale())}
            {token.expires && t('tokens.expires', { date: new Date(token.expires).toLocaleString(formattingLocale()) })}
          </small>
          <div>
            <button
              onClick={() => {
                change.reset()
                setDialog(token)
              }}
            >
              {t('tokens.revoke')}
            </button>
          </div>
        </div>
      ))}
      {dialog === 'new' && (
        <Dialog title={t('tokens.createApi')} pending={change.isPending} onClose={() => setDialog(null)}>
          <form className="sheet-body" onSubmit={submit}>
            <label>
              {t('common.name')}
              <input name="name" required maxLength={80} placeholder={t('tokens.nameExample')} />
            </label>
            {Object.entries(permissions).map(([scope, label]) => (
              <label key={scope}>
                <input name="scope" type="checkbox" value={scope} />
                {t(label)}
              </label>
            ))}
            <label>
              {t('tokens.expiresOptional')}
              <input name="expires" type="datetime-local" />
            </label>
            {change.isError && (
              <p role="alert">{errorMessage(change.error, t('tokens.createFailed'))}</p>
            )}
            <button className="primary-button" disabled={change.isPending}>
              {t('tokens.createAction')}
            </button>
          </form>
        </Dialog>
      )}
      {dialog && dialog !== 'new' && (
        <Dialog
          title={t('tokens.confirmRevoke', { name: dialog.name })}
          pending={change.isPending}
          onClose={() => setDialog(null)}
        >
          <div className="sheet-body">
            <p>{t('tokens.revokeSummary')}</p>
            {change.isError && (
              <p role="alert">{errorMessage(change.error, t('tokens.revokeFailed'))}</p>
            )}
            <button className="danger" disabled={change.isPending} onClick={() => change.mutate(dialog.id)}>
              {t('tokens.revokeAction')}
            </button>
          </div>
        </Dialog>
      )}
      {raw && (
        <Dialog
          title={t('tokens.copy')}
          onClose={() => {
            setRaw('')
            change.reset()
          }}
        >
          <div className="sheet-body">
            <label>
              {t('tokens.secret')}
              <input readOnly value={raw} onFocus={(event) => event.target.select()} />
            </label>
            <p>{t('tokens.once')}</p>
            <div className="ref-links">
              {navigator.clipboard && (
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(raw)
                      setCopied(true)
                      notify({ text: t('common.copied') })
                    } catch {
                      setCopied(false)
                    }
                  }}
                >
                  {copied ? t('common.copied') : t('common.copy')}
                </button>
              )}
              <button
                onClick={() => {
                  setRaw('')
                  change.reset()
                }}
              >
                {t('tokens.done')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  )
}
