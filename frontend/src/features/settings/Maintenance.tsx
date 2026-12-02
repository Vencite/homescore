import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Download, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ApiError, api, errorMessage } from '../../lib/api'

import { Updates } from './Updates'
import { maintenanceDate } from './maintenanceDate'
import { maintenanceTabs } from './maintenanceTabs'

const kinds = { daily: 'Automatyczna', manual: 'Ręczna', 'pre-update': 'Przed aktualizacją' }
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
  { key: 'daily', label: 'Automatyczne', max: 365 },
  { key: 'manual', label: 'Ręczne', max: 365 },
  { key: 'preUpdate', label: 'Przed aktualizacją', max: 365 },
  { key: 'budgetMiB', label: 'Limit miejsca (MiB)', max: 1048576 },
  { key: 'reserveMiB', label: 'Rezerwa (MiB)', max: 1048576 },
] as const

const numberFormat = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 })
function size(bytes: number) {
  return bytes >= 1048576 ? numberFormat.format(bytes / 1048576) + ' MiB' : numberFormat.format(bytes / 1024) + ' KiB'
}


export function Maintenance({ path, onNavigate }: { path: string; onNavigate: (path: string) => void }) {
  return (
    <div className="stack settings-page">
      <nav className="segments maintenance-tabs" aria-label="Administracja">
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
            <span>{label}</span>
          </a>
        ))}
      </nav>
      {path === maintenanceTabs[0].path ? <Backups /> : path === maintenanceTabs[1].path ? <Updates /> : <Diagnostics />}
    </div>
  )
}

function Backups() {
  const cache = useQueryClient()
  const status = useQuery({
    queryKey: statusKey,
    queryFn: () => api<Status>('/admin/backups'),
    retry: (count, error) => count < 2 && error instanceof ApiError && error.status === 409,
    refetchInterval: 30000,
  })
  const create = useMutation({
    mutationFn: () => api<Backup>('/admin/backups', 'POST'),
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
          <h2>Stan kopii</h2>
          <button className="primary-button" disabled={create.isPending || status.isPending} onClick={() => create.mutate()}>
            <Plus size={17} aria-hidden="true" /> {create.isPending ? 'Tworzenie…' : 'Utwórz kopię'}
          </button>
        </div>
        {status.isPending && <p role="status">Sprawdzam stan kopii…</p>}
        {status.isError && (
          <p className="form-error" role="alert">
            {errorMessage(status.error, 'Nie udało się odczytać kopii.')} <button onClick={() => void status.refetch()}>Ponów</button>
          </p>
        )}
        {data && (
          <dl className="maintenance-metrics">
            <div><dt>Ostatnia udana</dt><dd>{maintenanceDate(data.lastSuccess, data.timezone)}</dd></div>
            <div><dt>Następna kopia</dt><dd>{data.config.enabled ? maintenanceDate(data.next, data.timezone) : 'Wyłączona'}</dd></div>
            <div><dt>Rozmiar kopii</dt><dd>{size(data.bytes)}</dd></div>
          </dl>
        )}
        {data?.last?.outcome === 'error' && (
          <p className="form-error" role="alert">Ostatnia próba ({maintenanceDate(data.last.time, data.timezone)}) · {data.last.message}</p>
        )}
        {data?.problem && <p className="form-error" role="alert">{data.problem}</p>}
        {create.isSuccess && <p role="status">Kopia jest gotowa do pobrania.</p>}
        {create.isError && <p className="form-error" role="alert">{errorMessage(create.error, 'Nie udało się utworzyć kopii.')}</p>}
      </section>
      <section className="card">
        <h2>Zapisane kopie</h2>
        <p className="maintenance-note">Nieszyfrowane archiwa ZIP zawierają prywatne dane.</p>
        {data && backups.length === 0 && <p>Brak kopii.</p>}
        {backups.length > 0 && (
          <ul className="maintenance-list">
            {backups.map((backup) => (
              <li className="journal-row" key={backup.id}>
                <div className="row-copy">
                  <strong>{maintenanceDate(backup.created, data?.timezone)}</strong>
                  <p>{kinds[backup.kind]} · {size(backup.bytes)}{backup.pinned && ' · Przypięta'}</p>
                </div>
                <a className="maintenance-download" href={`/api/admin/backups/${backup.id}/zip`} download
                  aria-label={`Pobierz ZIP · ${maintenanceDate(backup.created, data?.timezone)} · ${kinds[backup.kind]}`}>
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
  const cache = useQueryClient()
  const save = useMutation({
    mutationFn: (next: Config) => api<Config>('/admin/backup-settings', 'PUT', next),
    onSuccess: () => cache.invalidateQueries({ queryKey: statusKey }),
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
      <h2>Ustawienia kopii</h2>
      <form className="profile-form" key={JSON.stringify(config)} onSubmit={submit}>
        <div className="backup-schedule">
          <label className="updates-toggle"><input name="enabled" type="checkbox" defaultChecked={config.enabled} /> Kopie automatyczne</label>
          <label>Godzina <input name="time" type="time" required defaultValue={config.time} /></label>
        </div>
        <fieldset className="backup-retention">
          <legend>Retencja</legend>
          <div className="maintenance-metrics">
            {quantityFields.map(({ key, label, max }) => (
              <label key={key}>{label} <input name={key} type="number" min={1} max={max} required defaultValue={config[key]} /></label>
            ))}
          </div>
        </fieldset>
        <div><button disabled={save.isPending} type="submit">{save.isPending ? 'Zapisywanie…' : 'Zapisz ustawienia'}</button></div>
        {save.isSuccess && <p role="status">Zapisano ustawienia kopii.</p>}
        {save.isError && <p className="form-error" role="alert">{errorMessage(save.error, 'Nie udało się zapisać ustawień.')}</p>}
      </form>
    </section>
  )
}

function Diagnostics() {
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
        <h2>Ostatnie zdarzenia</h2>
        <a className="maintenance-download" href="/api/admin/diagnostics/download" download>
          <Download size={17} aria-hidden="true" /> Pobierz log
        </a>
      </div>
      {log.isPending && <p role="status">Pobieranie zdarzeń…</p>}
      {log.isError && (
        <p className="form-error" role="alert">
          {errorMessage(log.error, 'Nie udało się odczytać diagnostyki.')} <button onClick={() => void log.refetch()}>Ponów</button>
        </p>
      )}
      {log.data?.length === 0 && <p>Brak ostatnich zdarzeń.</p>}
      {events.length > 0 && (
        <ul className="maintenance-list" aria-label="Zdarzenia diagnostyczne">
          {events.map((event) => (
            <li className="journal-row" key={event.id + event.time}>
              <div className="row-copy">
                <strong className={event.level === 'error' ? 'form-error' : undefined}>{event.message}</strong>
                <p>{maintenanceDate(event.time)} · {event.level === 'error' ? 'Błąd' : 'Informacja'} · {event.module}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {totalPages > 1 && (
        <nav className="diagnostics-pagination" aria-label="Strony logu">
          <button type="button" aria-label="Poprzednia strona" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span role="status">Strona {currentPage + 1} z {totalPages}</span>
          <button type="button" aria-label="Następna strona" disabled={currentPage + 1 === totalPages} onClick={() => setPage(currentPage + 1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </nav>
      )}
    </section>
  )
}
