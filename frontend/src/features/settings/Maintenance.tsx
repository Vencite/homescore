import { useToast } from '../../lib/toast'
import { formattingLocale } from '../../locales/language'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download, Plus, ShieldCheck, Archive, CalendarClock, Activity } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ApiError, api, errorMessage } from '../../lib/api'

import { Updates } from './Updates'
import { maintenanceDate } from './maintenanceDate'
import { maintenanceTabs } from './maintenanceTabs'

const kinds = { daily: 'backup.automaticKind', manual: 'backup.manual', 'pre-update': 'backup.beforeUpdate' }
type Kind = keyof typeof kinds
type Backup = { id: string; created: string; kind: Kind; bytes: number; pinned: boolean; verification: 'ok' }
type Config = {
  enabled: boolean
  time: string
  daily: number
  manual: number
  preUpdate: number
  budgetMiB: number
  reserveMiB: number
}
type Status = {
  config: Config
  backups: Backup[]
  last: { time: string; kind: Kind; outcome: 'ok' | 'error'; message: string } | null
  lastSuccess: string | null
  next: string | null
  problem?: string
  bytes: number
  timezone: string
}
const eventsPerPage = 10

type Event = { time: string; level: 'info' | 'error'; module: string; id: string; message: string }

const statusKey = ['admin', 'backups']
const quantityFields = [
  { key: 'daily', label: 'backup.automaticPlural', max: 365 },
  { key: 'manual', label: 'backup.manualPlural', max: 365 },
  { key: 'preUpdate', label: 'backup.beforeUpdate', max: 365 },
  { key: 'budgetMiB', label: 'backup.spaceLimit', max: 1048576 },
  { key: 'reserveMiB', label: 'backup.reserve', max: 1048576 },
] as const

function size(bytes: number) {
  const numberFormat = new Intl.NumberFormat(formattingLocale(), { maximumFractionDigits: 1 })
  return bytes >= 1048576 ? numberFormat.format(bytes / 1048576) + ' MiB' : numberFormat.format(bytes / 1024) + ' KiB'
}


export function Maintenance({ path, onNavigate }: { path: string; onNavigate: (path: string) => void }) {
  const { t } = useTranslation()
  return (
    <div className="stack settings-page">
      <nav className="segments maintenance-tabs" aria-label={t('settings.administration')}>
        {maintenanceTabs.map(({ path: target, label, icon: Icon }) => (
          <a
            key={target}
            href={target}
            aria-current={path === target ? 'page' : undefined}
            onClick={(event) => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
              event.preventDefault()
              onNavigate(target)
            }}
          >
            <Icon size={17} aria-hidden="true" />
            <span>{t(label)}</span>
          </a>
        ))}
      </nav>
      {path === maintenanceTabs[0].path ? <Backups /> : path === maintenanceTabs[1].path ? <Updates /> : <Diagnostics />}
    </div>
  )
}

function Backups() {
  const { t } = useTranslation()
  const notify = useToast()
  const cache = useQueryClient()
  const status = useQuery({
    queryKey: statusKey,
    queryFn: () => api<Status>('/admin/backups'),
    retry: (count, error) => count < 2 && error instanceof ApiError && error.status === 409,
    refetchInterval: 30000,
  })
  const create = useMutation({
    mutationFn: () => api<Backup>('/admin/backups', 'POST'),
    onSuccess: () => notify({ text: t('backup.ready') }),
    onSettled: () => cache.invalidateQueries({ queryKey: statusKey }),
  })
  const data = status.data
  const backups = data ? [...data.backups].reverse() : []
  if (create.data && !backups.some(({ id }) => id === create.data.id) && (status.isFetching || status.isError)) {
    backups.unshift(create.data)
  }

  return (
    <>
      <section className="card">
        <div className="section-head maintenance-heading">
          <h2><ShieldCheck aria-hidden="true" />{t('backup.status')}</h2>
          <button className="primary-button" disabled={create.isPending || status.isPending} onClick={() => create.mutate()}>
            <Plus size={17} aria-hidden="true" /> {create.isPending ? t('auth.creating') : t('backup.create')}
          </button>
        </div>
        {status.isPending && <p role="status">{t('backup.checking')}</p>}
        {status.isError && (
          <p className="form-error" role="alert">
            {errorMessage(status.error, t('backup.readFailed'))} <button onClick={() => void status.refetch()}>{t('common.retryShort')}</button>
          </p>
        )}
        {data && (
          <dl className="maintenance-metrics">
            <div><dt>{t('backup.lastSuccess')}</dt><dd>{maintenanceDate(data.lastSuccess, data.timezone)}</dd></div>
            <div><dt>{t('backup.next')}</dt><dd>{data.config.enabled ? maintenanceDate(data.next, data.timezone) : t('common.disabled')}</dd></div>
            <div><dt>{t('backup.size')}</dt><dd>{size(data.bytes)}</dd></div>
          </dl>
        )}
        {data?.last?.outcome === 'error' && (
          <p className="form-error" role="alert">{t('backup.lastAttempt', { date: maintenanceDate(data.last.time, data.timezone) })} · {t('backup.attemptFailed')}</p>
        )}
        {data?.problem && <p className="form-error" role="alert">{t('backup.budgetExceeded')}</p>}
        {create.isError && <p className="form-error" role="alert">{errorMessage(create.error, t('backup.createFailed'))}</p>}
      </section>
      <section className="card">
        <h2><Archive aria-hidden="true" />{t('backup.saved')}</h2>
        <p className="maintenance-note">{t('backup.warning')}</p>
        {data && backups.length === 0 && <p>{t('backup.empty')}</p>}
        {backups.length > 0 && (
          <ul className="maintenance-list">
            {backups.map((backup) => (
              <li className="journal-row" key={backup.id}>
                <div className="row-copy">
                  <strong>{maintenanceDate(backup.created, data?.timezone)}</strong>
                  <p>{t(kinds[backup.kind])} · {size(backup.bytes)}{backup.pinned && t('backup.pinned')}</p>
                </div>
                <a className="maintenance-download" href={`/api/admin/backups/${backup.id}/zip`} download
                  aria-label={t('backup.downloadZip', { date: maintenanceDate(backup.created, data?.timezone), kind: t(kinds[backup.kind]) })}>
                  <Download size={17} aria-hidden="true" /> ZIP
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      {data && <BackupSettings config={data.config} />}
    </>
  )
}

function BackupSettings({ config }: { config: Config }) {
  const { t } = useTranslation()
  const notify = useToast()
  const cache = useQueryClient()
  const save = useMutation({
    mutationFn: (next: Config) => api<Config>('/admin/backup-settings', 'PUT', next),
    onSuccess: () => {
      notify({ text: t('backup.settingsSaved') })
      return cache.invalidateQueries({ queryKey: statusKey })
    },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    save.mutate({
      enabled: form.has('enabled'),
      time: String(form.get('time')),
      daily: Number(form.get('daily')),
      manual: Number(form.get('manual')),
      preUpdate: Number(form.get('preUpdate')),
      budgetMiB: Number(form.get('budgetMiB')),
      reserveMiB: Number(form.get('reserveMiB')),
    })
  }
  return (
    <section className="card">
      <h2><CalendarClock aria-hidden="true" />{t('backup.settings')}</h2>
      <form className="profile-form" key={JSON.stringify(config)} onSubmit={submit}>
        <div className="backup-schedule">
          <label className="updates-toggle"><input name="enabled" type="checkbox" defaultChecked={config.enabled} /> {' ' + t('backup.automatic')}</label>
          <label>{t('backup.hour')}{' '} <input name="time" type="time" required defaultValue={config.time} /></label>
        </div>
        <fieldset className="backup-retention">
          <legend>{t('backup.retention')}</legend>
          <div className="maintenance-metrics">
            {quantityFields.map(({ key, label, max }) => (
              <label key={key}>{t(label)} <input name={key} type="number" min={1} max={max} required defaultValue={config[key]} /></label>
            ))}
          </div>
        </fieldset>
        <div><button disabled={save.isPending} type="submit">{save.isPending ? t('common.saving') : t('backup.saveSettings')}</button></div>
        {save.isError && <p className="form-error" role="alert">{errorMessage(save.error, t('backup.settingsFailed'))}</p>}
      </form>
    </section>
  )
}

function Diagnostics() {
  const { t } = useTranslation()
  const [page, setPage] = useState(0)
  const log = useQuery({
    queryKey: ['admin', 'diagnostics'],
    queryFn: () => api<Event[]>('/admin/diagnostics'),
    refetchInterval: 30000,
  })
  const totalPages = Math.ceil((log.data?.length ?? 0) / eventsPerPage)
  const currentPage = Math.max(0, Math.min(page, totalPages - 1))
  const events = log.data?.slice(currentPage * eventsPerPage, (currentPage + 1) * eventsPerPage) ?? []
  return (
    <section className="card">
      <div className="section-head maintenance-heading">
        <h2><Activity aria-hidden="true" />{t('diagnostics.recent')}</h2>
        <a className="maintenance-download" href="/api/admin/diagnostics/download" download>
          <Download size={17} aria-hidden="true" /> {' ' + t('diagnostics.download')}
        </a>
      </div>
      {log.isPending && <p role="status">{t('diagnostics.loading')}</p>}
      {log.isError && (
        <p className="form-error" role="alert">
          {errorMessage(log.error, t('diagnostics.loadFailed'))} <button onClick={() => void log.refetch()}>{t('common.retryShort')}</button>
        </p>
      )}
      {log.data?.length === 0 && <p>{t('diagnostics.empty')}</p>}
      {events.length > 0 && (
        <ul className="maintenance-list" aria-label={t('diagnostics.events')}>
          {events.map((event) => (
            <li className="journal-row" key={event.id + event.time}>
              <div className="row-copy">
                <strong className={event.level === 'error' ? 'form-error' : undefined}>{event.message}</strong>
                <p>{maintenanceDate(event.time)} · {event.level === 'error' ? t('common.error') : t('diagnostics.info')} · {event.module}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <nav className="diagnostics-pagination" aria-label={t('diagnostics.logPages')}>
          <button type="button" aria-label={t('diagnostics.previous')} disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span role="status">{t('diagnostics.pageCount', { page: currentPage + 1, total: totalPages })}</span>
          <button type="button" aria-label={t('diagnostics.next')} disabled={currentPage + 1 === totalPages} onClick={() => setPage(currentPage + 1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </nav>
      )}
    </section>
  )
}
