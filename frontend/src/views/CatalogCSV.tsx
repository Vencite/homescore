import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ChartNoAxesCombined, Check, Download, FileUp, Plus, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { OverflowMenu } from '../components/ui/OverflowMenu'
import { Dialog } from '../components/ui/Dialog'
import { api, ApiError, errorMessage } from '../lib/api'
import { useCategoriesAll, useRoomsAll } from '../lib/tasks'
import { useToast } from '../lib/toast'
import { CSVReview, type Draft, type Report } from './CSVReview'

const endpoint = '/tasks/csv'
export function CatalogActions({ householdId, children, createTask, ready }: {
  householdId: string; children?: ReactNode; createTask: () => void; ready: boolean
}) {
  const { t } = useTranslation()
  const [dialog, setDialog] = useState<'import' | 'export'>()
  const [archived, setArchived] = useState(false)
  const closeDialog = () => setDialog(undefined)
  return <>
    <OverflowMenu label={t('catalog.moreActions')}>
      {(close) => <>
        <button type="button" disabled={!ready} onClick={() => { close(); createTask() }}>
          <Plus aria-hidden="true" />{t('catalog.newTask')}
        </button>
        {children}
        <a className="nav-link" href="/ustawienia/bilans" onClick={close}><ChartNoAxesCombined size={17} aria-hidden="true" />{t('workload.balance')}</a>
        <button type="button" onClick={() => { close(); setDialog('import') }}>
          <Upload aria-hidden="true" />{t('csv.import')}
        </button>
        <button type="button" onClick={() => { close(); setArchived(false); setDialog('export') }}>
          <Download aria-hidden="true" />{t('csv.export')}
        </button>
      </>}
    </OverflowMenu>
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

const emptyDraft: Draft = { version: 1, map: {}, stage: {}, choices: {}, exclude: [] }

type PreviewInput = { file?: File; delimiter: string; draft: Draft }
type Result = { created: number; updated: number; skipped: number; references: number }

function requestBody({ file, delimiter, draft }: PreviewInput) {
  const data = new FormData()
  if (file) data.append('file', file)
  data.append('delimiter', delimiter)
  data.append('reconcile', JSON.stringify(draft))
  return data
}

function ImportCSV({ householdId, onClose }: { householdId: string; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const notify = useToast()
  const cache = useQueryClient()
  const rooms = useRoomsAll(householdId)
  const categories = useCategoriesAll(householdId)
  const picker = useRef<HTMLInputElement>(null)
  const [input, setInput] = useState<PreviewInput>({ delimiter: '', draft: emptyDraft })
  const [response, setResponse] = useState<{ input: PreviewInput; report?: Report; error?: string }>()
  const [committing, setCommitting] = useState(false)
  const [commitError, setCommitError] = useState('')
  const [result, setResult] = useState<Result>()
  const verified = response?.input === input
  const report = response?.input.file === input.file ? response?.report : undefined
  const busy = Boolean(input.file && !verified && !result)
  const refresh = () => setInput((value) => ({ ...value }))

  useEffect(() => {
    if (!input.file) return
    let current = true
    const delay = window.setTimeout(async () => {
      try {
        const report = await api<Report>(endpoint + '/preview', 'POST', requestBody(input))
        if (current) setResponse({ input, report })
      } catch (failure) {
        if (current) setResponse({ input, error: errorMessage(failure, t('csv.failed')) })
      }
    }, 180)
    return () => {
      current = false
      window.clearTimeout(delay)
    }
  }, [input, t])

  async function commit() {
    if (!verified || !report?.confirmation || committing) return
    setCommitting(true)
    setCommitError('')
    const data = requestBody(input)
    data.append('confirmation', report.confirmation)
    try {
      const result = await api<Result>(endpoint + '/import', 'POST', data)
      setResult(result)
      void cache.invalidateQueries({ queryKey: ['tasks'] })
      void cache.invalidateQueries({ queryKey: ['recommendations'] })
      notify({ text: t('csv.result', result) })
    } catch (failure) {
      setCommitError(errorMessage(failure, t('csv.failed')))
      // The response may have been lost after the write. Always review current state before retrying.
      refresh()
      if (failure instanceof ApiError && failure.status === 409) {
        setCommitError(t('csv.reviewChanged'))
        void rooms.refetch()
        void categories.refetch()
      }
    } finally {
      setCommitting(false)
    }
  }

  const noChanges = verified && report && !report.invalid && !report.file_issue && !report.new && !report.updated
  const reason = busy ? t('csv.validating') : !input.file ? t('csv.selectFirst')
    : report?.file_issue ? t('csv.fixFile')
    : report?.invalid ? t('csv.resolveCount', { count: report.invalid })
    : response?.error ? t('csv.previewFailed') : ''
  const ready = verified && Boolean(report?.confirmation)
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })
  return <Dialog title={t('csv.import')} onClose={onClose} pending={committing} dirty={Boolean(input.file && !result && !noChanges)}
    className="csv-dialog" fullScreen footer={(dismiss) => <>
      {!result && reason && <small id="csv-import-status" role="status">{reason}</small>}
      <div className="toolbar">
        {!result && !noChanges && <button type="button" disabled={committing} onClick={dismiss}>{t('common.cancel')}</button>}
        {result || noChanges ? <button type="button" className="primary-button" onClick={onClose}>
          <Check size={17} aria-hidden="true" />{t('common.close')}
        </button> : <button type="button" className="primary-button" disabled={!ready || committing}
          aria-describedby={reason ? 'csv-import-status' : undefined} onClick={() => void commit()}>
          <Upload size={17} aria-hidden="true" />
          {committing ? t('common.saving') : ready && report ? t('csv.importCount', { count: report.new + report.updated }) : t('csv.import')}
        </button>}
      </div>
    </>}>
    <div className="sheet-body catalog-csv" aria-busy={busy || committing}>
      {result ? <p role="status">{t('csv.result', result)}</p> : <>
        <div className="csv-file">
          <FileUp size={20} aria-hidden="true" />
          {input.file && <div><strong>{input.file.name}</strong><br /><small>{t('csv.fileSize', { size: number.format(input.file.size / 1024) })}</small></div>}
          <button type="button" data-initial-focus="true" disabled={committing} onClick={() => picker.current?.click()}>
            {t(input.file ? 'common.change' : 'csv.file')}
          </button>
          <input ref={picker} type="file" hidden accept=".csv,text/csv" aria-label={t('csv.file')} onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) {
              setCommitError('')
              setInput((value) => ({ ...value, file, draft: emptyDraft }))
            }
          }} />
        </div>
        <details>
          <summary>{t('csv.fileOptions')}</summary>
          <label className="field">{t('csv.delimiter')}
            <select value={input.delimiter} disabled={committing} onChange={(event) => {
              const delimiter = event.target.value
              setCommitError('')
              setInput((value) => ({ ...value, delimiter, draft: emptyDraft }))
            }}>
              <option value="">{t('csv.auto')}</option>
              <option value="comma">{t('csv.comma')}</option>
              <option value="semicolon">{t('csv.semicolon')}</option>
            </select>
          </label>
        </details>
        {(!input.file || report?.file_issue) && <a className="maintenance-download" href={'/api' + endpoint + '?template=true'} download>
          <Download size={17} aria-hidden="true" />{t('csv.template')}
        </a>}
        {verified && response.error && <div className="toolbar">
          <p className="form-error" role="alert">{response.error}</p>
          <button type="button" onClick={refresh}>{t('common.retry')}</button>
        </div>}
        {commitError && <p className="form-error" role="alert">{commitError}</p>}
        {report && <CSVReview report={report} draft={input.draft} verified={verified} disabled={committing}
          rooms={rooms.data ?? []} categories={categories.data ?? []}
          change={(draft) => setInput((value) => ({ ...value, draft }))} />}
        {noChanges && <p role="status">{t('csv.noChanges')}</p>}
      </>}
    </div>
  </Dialog>
}
