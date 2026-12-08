import { useState } from 'react'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { SlidersHorizontal, Search, Wallet, Users, ReceiptText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../components/ui/Dialog'
import { FilterDrawer } from '../../components/ui/FilterDrawer'
import { FilterLayout } from '../../components/ui/FilterLayout'
import { QueryState } from '../../components/ui/JournalRows'
import { OverflowMenu } from '../../components/ui/OverflowMenu'
import { PeriodToolbar } from '../../components/ui/PeriodToolbar'
import { UserAvatar } from '../../components/UserAvatar'
import { api, errorMessage, getApiUser } from '../../lib/api'
import { displayDate } from '../../lib/calendar'
import { formattingLocale } from '../../locales/language'
import { useToast } from '../../lib/toast'
import { expenseKeys, formatMoney, refreshExpenses, useExpenseOptions, type Category, type Currency, type Expense, type Identity, type Summary } from './expenses'
import { ExpenseSheet } from './ExpenseSheet'
import { ExpenseSettings } from './ExpenseSettings'
import { MapLink } from './ExpenseLocation'
import { ExpenseCSV } from './ExpenseCSV'

const defaults = { payer: '', participant: '', category: '' }
type ExpensePage = { items: Expense[]; next: string }
const monthDate = (month: string) => new Date(month + '-01T00:00:00Z')
function stepMonth(value: string, delta: number) {
  const date = monthDate(value)
  date.setUTCMonth(date.getUTCMonth() + delta)
  return date.toISOString().slice(0, 7)
}

export function ExpensesView({ identity, owner }: { identity: Identity; owner: boolean }) {
  const { currency, categories } = useExpenseOptions(identity)
  if (!currency.data) return <QueryState failed={currency.isError} retry={currency.refetch} />
  return <Journal identity={identity} currency={currency.data} categories={categories.data ?? []} owner={owner} />
}

function Journal({ identity, currency, categories, owner }: {
  identity: Identity; currency: Currency; categories: Category[]; owner: boolean
}) {
  const { t, i18n } = useTranslation()
  const cache = useQueryClient()
  const notify = useToast()
  const [month, setMonth] = useState(currency.today.slice(0, 7))
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(false)
  const [applied, setApplied] = useState(defaults)
  const [mode, setMode] = useState<'journal' | 'statistics'>('journal')
  const [viewing, setViewing] = useState<Expense>()
  const [exporting, setExporting] = useState(false)
  const [exportLocation, setExportLocation] = useState(false)
  const [editing, setEditing] = useState<Expense>()
  const [removing, setRemoving] = useState<Expense>()
  const [settings, setSettings] = useState(false)
  const [importing, setImporting] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const from = month + '-01'
  const end = monthDate(stepMonth(month, 1))
  end.setUTCDate(0)
  const query = new URLSearchParams({ dateFrom: from, dateTo: end.toISOString().slice(0, 10), ...applied, q: search.trim() }).toString()
  const key = expenseKeys(identity)
  const actor = identity.actor
  const list = useInfiniteQuery({
    queryKey: [...key, 'list', query], initialPageParam: '', getNextPageParam: (page: ExpensePage) => page.next || undefined,
    queryFn: ({ pageParam }) => api<ExpensePage>('/expenses?' + query + (pageParam ? '&before=' + pageParam : ''), 'GET', undefined, actor),
  })
  const summary = useQuery({
    queryKey: [...key, 'summary', query], queryFn: () => api<Summary>('/expenses/summary?' + query, 'GET', undefined, actor),
  })
  const memberName = (id: string) => currency.members.find(member => member.id === id)?.name ?? t('common.member')
  const categoryName = (id: string) => categories.find(item => item.id === id)?.name ?? t('expense.uncategorized')
  const money = (amount: number) => formatMoney(amount, currency)
  const monthLabel = (value: string) => new Intl.DateTimeFormat(formattingLocale(), { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(monthDate(value))
  const expenses = list.data?.pages.flatMap(page => page.items) ?? []
  const groups = new Map<string, Expense[]>()
  for (const item of expenses) {
    const group = groups.get(item.date) ?? []
    group.push(item)
    groups.set(item.date, group)
  }

  async function remove() {
    if (!removing || pending || getApiUser() !== actor) return
    setPending(true)
    setError('')
    try {
      await api('/expenses/' + removing.id, 'DELETE', { revision: removing.revision }, actor)
      if (getApiUser() === actor) {
        refreshExpenses(cache, identity)
        notify({ text: t('expense.removed') })
        setRemoving(undefined)
      }
    } catch (failure) { setError(errorMessage(failure, t('expense.failed'))) }
    finally { setPending(false) }
  }
  const count = Object.values(applied).filter(Boolean).length
  const panel = filters && <FilterDrawer title={t('common.filters')} value={applied} defaults={defaults} applyLabel={t('history.show')}
    onApply={setApplied} onClose={() => setFilters(false)}>
    {(draft, update) => <>
      {(['payer', 'participant'] as const).map(field => <label key={field}>{t(field === 'payer' ? 'expense.payer' : 'expense.participant')}
        <select value={draft[field]} onChange={event => update({ [field]: event.target.value })}>
          <option value="">{t('common.all')}</option>
          {currency.members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </label>)}
      <label>{t('expense.category')}<select value={draft.category} onChange={event => update({ category: event.target.value })}>
        <option value="">{t('common.all')}</option><option value="-">{t('expense.uncategorized')}</option>
        {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select></label>
    </>}
  </FilterDrawer>

  return <FilterLayout panel={panel}>
    <div className="stack">
      <PeriodToolbar previous={() => { if (month > '1900-01') setMonth(stepMonth(month, -1)) }}
        next={() => { if (month < currency.today.slice(0, 7)) setMonth(stepMonth(month, 1)) }}
        range={new Date(month + '-01T12:00:00').toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' })}
        current={month !== currency.today.slice(0, 7) ? { label: t('expense.currentMonth'), onClick: () => setMonth(currency.today.slice(0, 7)) } : undefined}
        picker={<input type="month" aria-label={t('expense.period')} min="1900-01" max={currency.today.slice(0, 7)} value={month}
          onClick={event => { try { event.currentTarget.showPicker() } catch { /* unsupported */ } }}
          onChange={event => { if (/^\d{4}-\d{2}$/.test(event.target.value) && event.target.validity.valid) setMonth(event.target.value) }} />}
        search={<label className="search-field"><Search aria-hidden="true" />
        <input type="search" aria-label={t('expense.search')} placeholder={t('expense.search')} maxLength={160} value={search}
          onChange={event => setSearch(event.target.value)} /></label>}
        actions={<><button type="button" className="catalog-filter" aria-label={t('common.filters') + (count ? ' (' + count + ')' : '')}
          aria-expanded={filters} onClick={() => setFilters(value => !value)}><SlidersHorizontal aria-hidden="true" /><span>{t('common.filters')}</span>{count || null}</button>
        <OverflowMenu label={t('expense.actions')}>{close => <>
          <button type="button" onClick={() => { close(); setSettings(true) }}>{t('expense.settings')}</button>
          <button type="button" onClick={() => { close(); setExportLocation(false); setExporting(true) }}>{t('expense.csvExport')}</button>
          <button type="button" onClick={() => { close(); setImporting(true) }}>{t('expense.csvImport')}</button>
        </>}</OverflowMenu></>}
      />
      <div className="segments">
        <button type="button" aria-pressed={mode === 'journal'} onClick={() => setMode('journal')}>{t('expense.journal')}</button>
        <button type="button" aria-pressed={mode === 'statistics'} onClick={() => setMode('statistics')}>{t('statistics.title')}</button>
      </div>
      <div className="dashboard-columns">
        <section className="card">
          <h2><Wallet aria-hidden="true" />{t('expense.total')}</h2>
          {summary.data ? <>
            <strong className="score-value">{money(summary.data.total_minor)}</strong>
            {summary.data.previous_total_minor !== null && <p>
              {monthLabel(summary.data.previous_month.slice(0, 7))} · {money(summary.data.previous_total_minor)}
            </p>}
            {mode === 'statistics' && <ul className="ranked-list">{summary.data.categories.map(category => <li className="journal-row" key={category.category_id}>
              <span className="row-copy">{categoryName(category.category_id)}</span><strong>{money(category.amount_minor)}</strong>
            </li>)}</ul>}
          </> : <QueryState failed={summary.isError} retry={summary.refetch} />}
        </section>
        {summary.data && summary.data.members.length > 0 && <section className="card">
          <h2><Users aria-hidden="true" />{t('common.members')}</h2>
          <ul className="ranked-list">
            {summary.data.members.map(member => <li className="journal-row" key={member.member_id}>
              <UserAvatar user={{ id: member.member_id, name: memberName(member.member_id), email: '' }} />
              <div className="row-copy"><strong>{memberName(member.member_id)}</strong>
                <p>{t('expense.paid', { amount: money(member.paid_minor) })} · {t('expense.allocated', { amount: money(member.allocated_minor) })}</p>
              </div>
            </li>)}
          </ul>
        </section>}
        {mode === 'journal' && <section className="card dashboard-wide">
          <h2><ReceiptText aria-hidden="true" />{t('expense.journal')}</h2>
          {!list.data ? <QueryState failed={list.isError} retry={list.refetch} /> : expenses.length ? [...groups].map(([date, items]) =>
            <section className="stack" key={date}>
              <h3>{displayDate(date)}</h3>
              <ul>{items.map(item => {
                const shownAmount = money(item.amount_minor)
                const label = item.title || t('expense.untitledLabel', { amount: shownAmount, date: displayDate(date) })
                const split = item.allocations.length !== 1 || item.allocations[0].member_id !== item.payer_id
                return <li className="journal-row" key={item.id}>
                  <UserAvatar user={{ id: item.payer_id, name: memberName(item.payer_id), email: '' }} />
                  <div className="row-copy">
                    <h3 aria-label={label}>{item.title || shownAmount}</h3>
                    <p>{[memberName(item.payer_id), item.category_id && categoryName(item.category_id), split && t('expense.split'), item.location?.place_label || (item.location?.latitude !== undefined && t('expense.location'))].filter(Boolean).join(' · ')}</p>
                  </div>
                  {item.title && <strong className="points">{shownAmount}</strong>}
                  <OverflowMenu label={t('catalog.moreFor', { name: label })}>{close => <>
                    <button onClick={() => { close(); setViewing(item) }}>{t('history.details')}</button>
                    <button onClick={() => { close(); setEditing(item) }}>{t('common.edit')}</button>
                    <button onClick={() => { close(); setError(''); setRemoving(item) }}>{t('expense.delete')}</button>
                  </>}</OverflowMenu>
                </li>
              })}</ul>
            </section>) : <p>{t('expense.empty')}</p>}
          {list.hasNextPage && <button type="button" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{t('history.loadMore')}</button>}
          {list.isFetchNextPageError && <p role="alert">{t('history.pageFailed')}</p>}
        </section>}
      </div>
    </div>
    {viewing && <Dialog title={viewing.title || money(viewing.amount_minor)} onClose={() => setViewing(undefined)} compact>
      <div className="sheet-body">
        <p>{[displayDate(viewing.date), memberName(viewing.payer_id), viewing.category_id && categoryName(viewing.category_id)].filter(Boolean).join(' · ')}</p>
        {viewing.title && <strong>{money(viewing.amount_minor)}</strong>}
        {viewing.note && <p>{viewing.note}</p>}
        <ul className="ranked-list">{viewing.allocations.map(item => <li className="journal-row" key={item.member_id}>
          <span className="row-copy">{memberName(item.member_id)}</span><strong>{money(item.amount_minor)}</strong>
        </li>)}</ul>
        {viewing.location && <div className="stack">
          <h3>{t('expense.location')}</h3>
          {viewing.location.place_label && <p>{viewing.location.place_label}</p>}
          {viewing.location.accuracy_m !== undefined && <p>{t('expense.locationAccuracy', { meters: viewing.location.accuracy_m })}</p>}
          <MapLink location={viewing.location} />
        </div>}
      </div>
    </Dialog>}
    {exporting && <Dialog title={t('expense.csvExport')} onClose={() => setExporting(false)} compact>
      <div className="sheet-body">
        <label><input type="checkbox" checked={exportLocation} onChange={event => setExportLocation(event.target.checked)} />{t('expense.csvLocationInclude')}</label>
        <p>{t('expense.csvLocationPrivacy')}</p>
        <a className="maintenance-download" href={'/api/expenses/csv/export?' + query + (exportLocation ? '&includeLocation=true' : '')} download>
          {t('expense.csvExport')}
        </a>
      </div>
    </Dialog>}
    {editing && <ExpenseSheet identity={identity} entry={editing} onClose={() => setEditing(undefined)} />}
    {settings && <ExpenseSettings identity={identity} currency={currency} categories={categories} owner={owner} onClose={() => setSettings(false)} />}
    {importing && <ExpenseCSV identity={identity} currency={currency} categories={categories} onClose={() => setImporting(false)} />}
    {removing && <Dialog title={t('expense.confirmDelete')} swipe={false} pending={pending} onClose={() => setRemoving(undefined)}
      footer={dismiss => <>
        <button type="button" disabled={pending} onClick={dismiss}>{t('common.cancel')}</button>
        <button type="button" className="danger" disabled={pending} onClick={() => void remove()}>{t('expense.delete')}</button>
      </>}>
      <div className="sheet-body">{removing.title || money(removing.amount_minor)}{error && <p role="alert">{error}</p>}</div>
    </Dialog>}
  </FilterLayout>
}
