import { useId, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../components/ui/Dialog'
import { QueryState } from '../../components/ui/JournalRows'
import { api, errorMessage, getApiUser } from '../../lib/api'
import { displayDate } from '../../lib/calendar'
import type { SessionState } from '../../lib/homescore'
import { useToast } from '../../lib/toast'
import { ExpenseLocationFields } from './ExpenseLocation'
import { useExpenseLocation } from './location'
import { equalShares, formatMoney, minorDecimal, parseMinor, refreshExpenses, useExpenseOptions, type Category, type Currency, type Expense, type ExpenseInput, type Identity } from './expenses'

type Props = { identity: Identity; entry?: Expense; onClose: () => void }

export function ExpenseSheet(props: Props) {
  const { currency, categories } = useExpenseOptions(props.identity)
  const { t } = useTranslation()
  if (!currency.data) return <Dialog title={t('expense.add')} onClose={props.onClose} compact>
    <div className="sheet-body"><QueryState failed={currency.isError} retry={currency.refetch} /></div>
  </Dialog>
  return <ExpenseForm {...props} currency={currency.data} categories={categories.data ?? []} />
}

export function ExpenseOptionsPrefetch({ session }: { session: SessionState }) {
  useExpenseOptions({ household: session.household.id, actor: session.user.id })
  return null
}

function ExpenseForm({ identity, entry, onClose, currency, categories }: Props & { currency: Currency; categories: Category[] }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const notify = useToast()
  const formId = useId()
  const digits = currency.exponent
  const defaultPayer = entry?.payer_id ?? identity.actor
  const defaultDate = entry?.date ?? currency.today
  const initialAmount = entry ? minorDecimal(entry.amount_minor, digits) : ''
  const initialCustom = Object.fromEntries((entry?.allocations ?? []).map(item => [item.member_id, minorDecimal(item.amount_minor, digits)]))
  const initialMode = entry && (entry.allocations.length !== 1 || entry.allocations[0].member_id !== defaultPayer) ? 'custom' : 'payer'
  const [amount, setAmount] = useState(initialAmount)
  const location = useExpenseLocation(identity, entry?.location ?? null, !entry)
  const [title, setTitle] = useState(entry?.title ?? '')
  const [payer, setPayer] = useState(defaultPayer)
  const [date, setDate] = useState(defaultDate)
  const effectiveDate = date || defaultDate
  const [category, setCategory] = useState(entry?.category_id ?? '')
  const [note, setNote] = useState(entry?.note ?? '')
  const [mode, setMode] = useState<'payer' | 'equal' | 'custom'>(initialMode)
  const [participants, setParticipants] = useState(() => currency.members.filter(m => m.active).map(m => m.id))
  const [custom, setCustom] = useState(initialCustom)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const amountInput = useRef<HTMLInputElement>(null)
  const attempt = useRef<{ payload: string; key: string } | null>(null)
  const memberName = (id: string) => currency.members.find(member => member.id === id)?.name ?? t('common.member')
  const minor = parseMinor(amount, digits)
  const customShares = Object.entries(custom).flatMap(([member_id, raw]) => {
    const amount_minor = parseMinor(raw, digits)
    return amount_minor ? [{ member_id, amount_minor }] : []
  })
  const assigned = mode === 'custom' ? customShares.reduce((sum, item) => sum + item.amount_minor, 0) : minor ?? 0
  const remaining = (minor ?? 0) - assigned
  const validCustom = Object.values(custom).every(raw => raw.trim() === '' || parseMinor(raw, digits) !== null)
  const valid = minor !== null && minor > 0 && effectiveDate <= currency.today &&
    (mode !== 'equal' || participants.length > 0) && (mode !== 'custom' || validCustom && remaining === 0)
  const dirty = amount !== initialAmount || title !== (entry?.title ?? '') || payer !== defaultPayer || date !== defaultDate ||
    category !== (entry?.category_id ?? '') || note !== (entry?.note ?? '') || mode !== initialMode ||
    mode === 'custom' && JSON.stringify(custom) !== JSON.stringify(initialCustom) ||
    Boolean(entry && JSON.stringify(location.location) !== JSON.stringify(entry.location ?? null)) || Boolean(location.location?.place_label && !entry)
  const money = (value: number) => formatMoney(value, currency)
  const splitMembers = currency.members.filter(member => member.active || Object.hasOwn(initialCustom, member.id))
  const summary = [
    displayDate(effectiveDate), memberName(payer),
    category && categories.find(item => item.id === category)?.name,
    mode === 'payer' ? '' : t(mode === 'equal' ? 'expense.equal' : 'expense.custom'),
    note && t('common.note'),
  ].filter(Boolean).join(' · ')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid || minor === null || lock.current || getApiUser() !== identity.actor) return
    const place = location.location
    const locationInput = place?.latitude !== undefined || place?.place_label?.trim() ? place : null
    location.cancel()
    const input: ExpenseInput = {
      amount_minor: minor, currency: currency.currency, date: effectiveDate, payer_id: payer, title: title.trim(), category_id: category, note: note.trim(),
      ...(entry?.location || locationInput ? { location: locationInput } : {}),
      ...(mode === 'equal' ? { equal_members: [...participants].sort() } :
        { allocations: mode === 'custom' ? customShares : [{ member_id: payer, amount_minor: minor }] }),
    }
    const payload = JSON.stringify(input)
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('') }
    lock.current = true
    setPending(true)
    setError('')
    try {
      if (entry) await api('/expenses/' + entry.id, 'PATCH', { ...input, revision: entry.revision }, identity.actor)
      else await api('/expenses', 'POST', { ...input, idempotency_key: attempt.current.key }, identity.actor)
      if (getApiUser() === identity.actor) {
        refreshExpenses(cache, identity)
        notify({ text: t('expense.saved') })
        const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
        if (!entry && submitter?.value === 'continue') {
          // Keep the sheet, the payer, date and category; clear what differs per receipt.
          attempt.current = null
          setAmount('')
          setTitle('')
          setNote('')
          amountInput.current?.focus({ preventScroll: true })
        } else onClose()
      }
    } catch (failure) {
      if (getApiUser() === identity.actor) setError(errorMessage(failure, t('expense.failed')))
    } finally {
      lock.current = false
      setPending(false)
    }
  }

  return <Dialog title={t(entry ? 'expense.edit' : 'expense.add')} onClose={onClose} pending={pending} dirty={dirty} compact focusField
    fullScreen={!entry}
    footer={() => <>
      <button type="submit" className="primary-button" form={formId} disabled={!valid || pending}>
        {pending ? t('common.saving') : minor && !entry ? t('expense.saveAmount', { amount: money(minor) }) : t('common.saveChanges')}
      </button>
      {!entry && <button type="submit" form={formId} value="continue" disabled={!valid || pending}
        onMouseDown={event => event.preventDefault()}>{t('completion.saveAnother')}</button>}
    </>}>
    <form id={formId} className="sheet-body" onSubmit={submit}>
      <label>{t('expense.amount')} ({currency.currency})
        <input ref={amountInput} data-initial-focus="true" enterKeyHint="done" inputMode="decimal" autoComplete="off" maxLength={24} aria-invalid={Boolean(amount && !minor)}
          value={amount} onChange={event => setAmount(event.target.value)} />
      </label>
      {amount && !minor && <p className="field-error">{t('errors.expense_amount')}</p>}
      <p>{summary}</p>
      {location.location?.latitude !== undefined && <p>{t('expense.locationAdded')}</p>}
      <details open={entry ? true : undefined}>
        <summary>{t('expense.optionalDetails')}</summary>
        <div className="stack">
          <label>{t('expense.title')}<input maxLength={160} value={title} onChange={event => setTitle(event.target.value)} /></label>
          <div className="field-pair">
            <label>{t('expense.date')}<input type="date" max={currency.today} value={date} onChange={event => { if (date !== event.target.value) location.changeContext(); setDate(event.target.value) }} /></label>
            <label>{t('expense.payer')}<select value={payer} onChange={event => { if (payer !== event.target.value) location.changeContext(); setPayer(event.target.value) }}>
              {currency.members.filter(member => member.active || member.id === defaultPayer).map(member =>
                <option key={member.id} value={member.id}>{member.name}</option>)}
            </select></label>
          </div>
          <label>{t('expense.category')}<select value={category} onChange={event => setCategory(event.target.value)}>
            <option value="">{t('expense.uncategorized')}</option>
            {categories.filter(item => item.active || item.id === entry?.category_id).map(item =>
              <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>{t('common.note')}<textarea maxLength={2000} value={note} onChange={event => setNote(event.target.value)} /></label>
          <ExpenseLocationFields controls={location} />
          <details>
            <summary>{t('expense.split')} · {mode === 'payer' ? t('expense.allFor', { name: memberName(payer) }) : t(mode === 'equal' ? 'expense.equal' : 'expense.custom')}</summary>
            <div className="stack">
              <div className="segments segments-wide" role="group" aria-label={t('expense.split')}>
                {(['payer', 'equal', 'custom'] as const).map(item => <button key={item} type="button" aria-pressed={mode === item}
                  onClick={() => setMode(item)}>{t(item === 'payer' ? 'expense.payer' : item === 'equal' ? 'expense.equal' : 'expense.custom')}</button>)}
              </div>
              {mode === 'equal' && splitMembers.filter(member => member.active).map(member => <label key={member.id}>
                <input type="checkbox" checked={participants.includes(member.id)} onChange={event =>
                  setParticipants(current => event.target.checked ? [...current, member.id] : current.filter(id => id !== member.id))} />
                {member.name} {money(equalShares(minor ?? 0, participants).find(item => item.member_id === member.id)?.amount_minor ?? 0)}
              </label>)}
              {mode === 'custom' && splitMembers.map(member => <label key={member.id}>
                {member.name}<input inputMode="decimal" value={custom[member.id] ?? ''} maxLength={24}
                  onChange={event => setCustom(current => ({ ...current, [member.id]: event.target.value }))} />
              </label>)}
              {mode !== 'payer' && <p aria-live="polite">
                {t('expense.assigned', { amount: money(assigned) })} · {t('expense.remaining', {
                  amount: (remaining < 0 ? '−' : '') + money(Math.abs(remaining)),
                })}
              </p>}
              {mode === 'custom' && !validCustom && <p className="field-error">{t('errors.expense_split')}</p>}
            </div>
          </details>
        </div>
      </details>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  </Dialog>
}
