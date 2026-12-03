import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Download, MoreHorizontal, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AnchoredPopover } from '../components/ui/AnchoredPopover'
import { Dialog } from '../components/ui/Dialog'
import { api, ApiError, errorMessage } from '../lib/api'
import { categoryName, useCategoriesAll, useRoomsAll } from '../lib/tasks'
import { useToast } from '../lib/toast'
import { RefCreateSheet } from './RefCreateSheet'

const endpoint = '/tasks/csv'
const issuePageSize = 10
type ReferenceField = 'category' | 'room'
type Mappings = Partial<Record<ReferenceField, Record<string, string>>>
type Issue = { row: number; field: string; reason: string; value?: string }
type Report = {
  new: number; skipped: number; invalid: number; confirmation?: string
  sample: { row: number; name: string }[]
  issues: Issue[]
}

export function CatalogCSV({ householdId }: { householdId: string }) {
  const { t } = useTranslation()
  const [dialog, setDialog] = useState<'import' | 'export'>()
  const [archived, setArchived] = useState(false)
  const closeDialog = () => setDialog(undefined)
  return <>
    <AnchoredPopover label={t('csv.actions')} trigger={<MoreHorizontal aria-hidden="true" />} iconOnly>
      {(close) => <>
        <button type="button" onClick={() => { close(); setDialog('import') }}>
          <Upload aria-hidden="true" />{t('csv.import')}
        </button>
        <button type="button" onClick={() => { close(); setArchived(false); setDialog('export') }}>
          <Download aria-hidden="true" />{t('csv.export')}
        </button>
      </>}
    </AnchoredPopover>
    {dialog === 'import' && <ImportCSV householdId={householdId} onClose={closeDialog} />}
    {dialog === 'export' && <Dialog title={t('csv.export')} onClose={closeDialog} compact>
      <div className="sheet-body">
        <p>{t('csv.exportScope')}</p>
        <label><input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} />{t('csv.archived')}</label>
        <a className="maintenance-download" href={'/api' + endpoint + (archived ? '?all=true' : '')} download>
          <Download size={17} aria-hidden="true" />{t('csv.export')}
        </a>
      </div>
    </Dialog>}
  </>
}

function ImportCSV({ householdId, onClose }: { householdId: string; onClose: () => void }) {
  const { t } = useTranslation()
  const notify = useToast()
  const cache = useQueryClient()
  const rooms = useRoomsAll(householdId)
  const categories = useCategoriesAll(householdId)
  const [file, setFile] = useState<File>()
  const [delimiter, setDelimiter] = useState('')
  const [mapping, setMapping] = useState<Mappings>({})
  const [report, setReport] = useState<Report>()
  const [reference, setReference] = useState<{ field: ReferenceField; name: string }>()
  const [confirmed, setConfirmed] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)

  function setReferenceMapping(field: ReferenceField, name: string, id: string) {
    const values = { ...mapping[field], [name]: id }
    if (!id) delete values[name]
    const next = { ...mapping, [field]: values }
    setMapping(next)
    setConfirmed(false)
    return next
  }

  async function submit(commit: boolean, selectedMapping = mapping) {
    if (!file || pending) return
    const selectedFile = file
    setPending(true)
    setError('')
    function body() {
      const data = new FormData()
      data.append('file', selectedFile)
      data.append('delimiter', delimiter)
      data.append('mapping', JSON.stringify(selectedMapping))
      return data
    }
    async function preview() {
      const result = await api<Report>(endpoint + '/preview', 'POST', body())
      setReport(result)
      setPage(0)
      setConfirmed(Boolean(result.confirmation))
    }
    try {
      if (commit) {
        const data = body()
        data.append('confirmation', report?.confirmation ?? '')
        const result = await api<{ created: number; skipped: number }>(endpoint + '/import', 'POST', data)
        void cache.invalidateQueries({ queryKey: ['tasks'] })
        void cache.invalidateQueries({ queryKey: ['recommendations'] })
        notify({ text: t('csv.result', result) })
        onClose()
      } else {
        setConfirmed(false)
        await preview()
      }
    } catch (failure) {
      setError(errorMessage(failure, t('csv.failed')))
      if (failure instanceof ApiError && failure.status === 409) {
        setConfirmed(false)
        try { await preview() } catch { /* Keep the original confirmation error visible. */ }
      }
    } finally {
      setPending(false)
    }
  }

  const options = {
    room: (rooms.data ?? []).filter((item) => item.is_active),
    category: (categories.data ?? []).filter((item) => item.is_active).map((item) => ({ ...item, name: categoryName(item) })),
  }
  const visibleIssues = report?.issues.slice(page * issuePageSize, (page + 1) * issuePageSize) ?? []
  return <>
    <Dialog title={t('csv.import')} onClose={onClose} pending={pending} compact>
      <div className="sheet-body catalog-csv">
        <a className="maintenance-download" href={'/api' + endpoint + '?template=true'} download="homescore-template.csv">
          <Download size={17} aria-hidden="true" />{t('csv.template')}
        </a>
        <label>{t('csv.file')}
          <input type="file" accept=".csv,text/csv" disabled={pending} onChange={(event) => {
            setFile(event.target.files?.[0])
            setMapping({})
            setReport(undefined)
            setConfirmed(false)
            setError('')
          }} />
        </label>
        <label>{t('csv.delimiter')}
          <select value={delimiter} disabled={pending} onChange={(event) => {
            setDelimiter(event.target.value)
            setReport(undefined)
            setConfirmed(false)
          }}>
            <option value="">{t('csv.auto')}</option>
            <option value="comma">{t('csv.comma')}</option>
            <option value="semicolon">{t('csv.semicolon')}</option>
          </select>
        </label>
        {report && <div className="stack">
          <p role="status">{t('csv.summary', { added: report.new, skipped: report.skipped, invalid: report.invalid })}</p>
          {!!report.sample.length && <ul aria-label={t('csv.sample')}>{report.sample.map((row) =>
            <li key={row.row}>{t('csv.row', { row: row.row })} · {row.name}</li>
          )}</ul>}
          {!!visibleIssues.length && <ul className="csv-issues">{visibleIssues.map((issue, index) => {
            const field = issue.field
            const name = issue.value
            return <li key={index}>
              <p>{t('csv.row', { row: issue.row })}{field && ' · ' + field}{name !== undefined && ' · ' + name} · {t('csv.reason.' + issue.reason)}</p>
              {name !== undefined && (field === 'room' || field === 'category') && <>
                <label>{t(field === 'room' ? 'csv.mapRoom' : 'csv.mapCategory')}
                  <select value={Object.hasOwn(mapping[field] ?? {}, name) ? mapping[field]?.[name] : ''} disabled={pending} onChange={(event) => setReferenceMapping(field, name, event.target.value)}>
                    <option value="">{t('csv.resolveByName')}</option>
                    {options[field].map((item) => <option key={item.id} value={item.id}>
                      {item.name}{'kind' in item ? ' · ' + t('category.' + item.kind) : ''}
                    </option>)}
                  </select>
                </label>
                <button type="button" disabled={pending} onClick={() => setReference({ field, name })}>
                  {t(field === 'room' ? 'catalog.addRoom' : 'catalog.addCategory')}
                </button>
              </>}
            </li>
          })}</ul>}
          {report.issues.length > issuePageSize && <div className="toolbar">
            <button type="button" disabled={page === 0 || pending} onClick={() => setPage(page - 1)}>{t('weekly.previous')}</button>
            <span>{page + 1} / {Math.ceil(report.issues.length / issuePageSize)}</span>
            <button type="button" disabled={(page + 1) * issuePageSize >= report.issues.length || pending} onClick={() => setPage(page + 1)}>{t('weekly.next')}</button>
          </div>}
        </div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="sheet-actions">
          <button type="button" disabled={!file || pending} onClick={() => void submit(false)}>{t('csv.preview')}</button>
          <button type="button" className="primary-button" disabled={!confirmed || pending || !report || report.new + report.skipped === 0}
            onClick={() => void submit(true)}>{t('csv.confirm')}</button>
        </div>
      </div>
    </Dialog>
    {reference && <RefCreateSheet householdId={householdId} kind={reference.field} csvName={reference.name}
      onClose={() => setReference(undefined)} onCreated={(id) => void submit(false, setReferenceMapping(reference.field, reference.name, id))} />}
  </>
}
