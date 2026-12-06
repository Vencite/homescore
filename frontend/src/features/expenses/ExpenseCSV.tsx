import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../../components/ui/Dialog'
import { api, errorMessage, getApiUser } from '../../lib/api'
import { useToast } from '../../lib/toast'
import { formatMoney, refreshExpenses, type Category, type Currency, type Identity } from './expenses'

type Problem = { row: number; field: string; value: string }
type Report = { rows: number; ready: number; duplicates: number; total_minor: number; issues: Problem[]; confirmation?: string }

export function ExpenseCSV({ identity, currency, categories, onClose }: {
  identity: Identity; currency: Currency; categories: Category[]; onClose: () => void
}) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const notify = useToast()
  const [file, setFile] = useState<File>()
  const [report, setReport] = useState<Report>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [members, setMembers] = useState<Record<string, string>>({})
  const [mapping, setMapping] = useState<Record<string, { id?: string; name?: string }>>({})
  const [reviewed, setReviewed] = useState(false)

  async function run(commit: boolean) {
    if (!file || pending || getApiUser() !== identity.actor || commit && !report?.confirmation) return
    const data = new FormData()
    data.set('file', file)
    data.set('mapping', JSON.stringify({ members, categories: mapping }))
    if (commit && report?.confirmation) data.set('confirmation', report.confirmation)
    setPending(true)
    setError('')
    try {
      const result = await api<Report>('/expenses/csv/' + (commit ? 'import' : 'preview'), 'POST', data, identity.actor)
      if (getApiUser() !== identity.actor) return
      if (commit) {
        refreshExpenses(cache, identity)
        notify({ text: t('expense.csvImported') })
        onClose()
      } else {
        setReport(result)
        setReviewed(true)
      }
    } catch (failure) {
      setError(errorMessage(failure, t('expense.failed')))
    } finally { setPending(false) }
  }
  const resolutions = [...new Map(report?.issues.filter(p => ['payer', 'member', 'category'].includes(p.field))
    .map(p => [JSON.stringify([p.field === 'category', p.value]), p])).values()]
  return <Dialog title={t('expense.csvImport')} fullScreen onClose={onClose} pending={pending} dirty={Boolean(file)}
    footer={dismiss => <>
      <button type="button" disabled={pending} onClick={dismiss}>{t('common.cancel')}</button>
      <button type="button" disabled={!file || pending} onClick={() => void run(false)}>{t('expense.csvPreview')}</button>
      <button type="button" className="primary-button" disabled={!reviewed || !report?.confirmation || pending}
        onClick={() => void run(true)}>{t('expense.csvImport')}</button>
    </>}>
    <div className="sheet-body">
      <p>{t('expense.csvLocationPrivacy')}</p>
      <a className="maintenance-download" href="/api/expenses/csv/template" download>{t('expense.csvTemplate')}</a>
      <label>{t('expense.csvFile')}<input type="file" accept=".csv,text/csv" disabled={pending} onChange={event => {
        setFile(event.target.files?.[0]); setReport(undefined); setReviewed(false); setMembers({}); setMapping({})
      }} /></label>
      {report && <>
        <p>{t('expense.csvCounts', { ready: report.ready, duplicates: report.duplicates, errors: report.issues.length,
          amount: formatMoney(report.total_minor, currency) })}</p>
        {report.issues.slice(0, 30).map((problem, index) => <p key={index} className="field-error">
          {t('expense.csvIssue', { row: problem.row, field: t('expense.csvField.' + problem.field), value: problem.value })}
        </p>)}
        {resolutions.map(({ field, value }) => field === 'category' ? <div className="field-pair" key={'category:' + value}>
          <label>{value}<select disabled={pending} value={mapping[value]?.id ?? ''} onChange={event => {
            const id = event.target.value
            setReviewed(false); setMapping(current => ({ ...current, [value]: { id } }))
          }}><option value="">{t('expense.chooseCategory')}</option>
            {categories.filter(category => category.active).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>
          <label>{t('expense.newCategory')}<input maxLength={120} disabled={pending} value={mapping[value]?.name ?? ''} onChange={event => {
            const name = event.target.value
            setReviewed(false); setMapping(current => ({ ...current, [value]: { name } }))
          }} /></label>
        </div> : <label key={'member:' + value}>{value}
          <select disabled={pending} value={members[value] ?? ''} onChange={event => {
            const id = event.target.value
            setReviewed(false); setMembers(current => ({ ...current, [value]: id }))
          }}><option value="">{t('expense.chooseMember')}</option>
            {currency.members.filter(member => member.active).map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </label>)}
      </>}
      {error && <p role="alert" className="form-error">{error}</p>}
    </div>
  </Dialog>
}
