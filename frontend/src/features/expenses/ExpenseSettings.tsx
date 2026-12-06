import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Dialog } from '../../components/ui/Dialog'
import { api, errorMessage, getApiUser } from '../../lib/api'
import { ExpenseLocationSettings } from './ExpenseLocation'
import { refreshExpenses, type Category, type Currency, type Identity } from './expenses'

export function ExpenseSettings({ identity, currency, categories, owner, onClose }: {
  identity: Identity; currency: Currency; categories: Category[]; owner: boolean; onClose: () => void
}) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const [code, setCode] = useState(currency.currency)
  const [name, setName] = useState('')
  const [category, setCategory] = useState<Category>()
  const [archiving, setArchiving] = useState<Category>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function change(path: string, method: string, body?: object, done?: () => void) {
    if (pending || getApiUser() !== identity.actor) return
    setPending(true)
    setError('')
    try {
      await api(path, method, body, identity.actor)
      if (getApiUser() === identity.actor) {
        refreshExpenses(cache, identity)
        done?.()
      }
    } catch (failure) { setError(errorMessage(failure, t('expense.failed'))) }
    finally { setPending(false) }
  }

  function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void change('/expense-categories' + (category ? '/' + category.id : ''), category ? 'PATCH' : 'POST',
      { name }, () => { setName(''); setCategory(undefined) })
  }

  return <Dialog title={t('expense.settings')} onClose={onClose} pending={pending} dirty={Boolean(name.trim()) || code !== currency.currency}>
    <div className="sheet-body">
      {owner && <form className="stack" onSubmit={event => {
        event.preventDefault()
        void change('/expenses/currency', 'PUT', { currency: code })
      }}>
        <label>{t('expense.currency')}<select value={code} disabled={pending || currency.locked}
          onChange={event => setCode(event.target.value)}>
          {Object.keys(currency.supported).sort().map(key => <option key={key}>{key}</option>)}
        </select></label>
        {currency.locked ? <p>{t('errors.expense_currency_locked')}</p> :
          <button type="submit" disabled={pending || code === currency.currency}>{t('common.saveChanges')}</button>}
      </form>}
      <form className="stack" onSubmit={saveCategory}>
        <label>{t(category ? 'expense.renameCategory' : 'expense.newCategory')}
          <input required maxLength={120} disabled={pending} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <div className="toolbar">
          <button type="submit" disabled={pending || !name.trim()}>{t('common.saveChanges')}</button>
          {category && <button type="button" disabled={pending} onClick={() => { setName(''); setCategory(undefined) }}>{t('common.cancel')}</button>}
        </div>
      </form>
      <ul>{categories.map(item => <li className="journal-row" key={item.id}>
        <span className="row-copy">{item.name}{!item.active && <> · {t('catalog.archived')}</>}</span>
        <button type="button" disabled={pending} onClick={() => { setCategory(item); setName(item.name) }}>{t('common.edit')}</button>
        {item.active && <button type="button" disabled={pending} onClick={() => setArchiving(item)}>{t('catalog.archive')}</button>}
      </li>)}</ul>
      <ExpenseLocationSettings identity={identity} />
      {error && <p role="alert" className="form-error">{error}</p>}
    </div>
    {archiving && <Dialog title={t('expense.archiveCategory', { name: archiving.name })} onClose={() => setArchiving(undefined)} pending={pending} swipe={false}
      footer={dismiss => <>
        <button type="button" onClick={dismiss} disabled={pending}>{t('common.cancel')}</button>
        <button type="button" className="danger" disabled={pending}
          onClick={() => void change('/expense-categories/' + archiving.id, 'DELETE', undefined, () => setArchiving(undefined))}>{t('catalog.archive')}</button>
      </>}>
      <div className="sheet-body">{error && <p role="alert">{error}</p>}</div>
    </Dialog>}
  </Dialog>
}
