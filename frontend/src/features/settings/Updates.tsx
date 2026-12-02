import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Dialog } from '../../components/ui/Dialog'
import { ApiError, api, errorMessage } from '../../lib/api'
import { maintenanceDate } from './maintenanceDate'

type Candidate = { version: string; commit: string; digest: string }
type Operation = { id: string; phase: string; message?: string }
type Status = {
  currentVersion: string
  currentCommit: string
  online: boolean
  auto: boolean
  checked: string | null
  next: string | null
  available: Candidate | null
  operation: Operation | null
  checkError?: string
}
type Action = { action: 'check' } | { action: 'install'; candidate: Candidate } | { action: 'settings'; enabled: boolean }

const key = ['admin', 'updates']
const stages: Record<string, string> = {
  queued: 'Przyjęto żądanie. Oczekiwanie na updater…',
  checking: 'Sprawdzanie wydań…',
  pulling: 'Pobieranie obrazu…',
  backup: 'Tworzenie kopii przed aktualizacją…',
  installing: 'Instalowanie aktualizacji…',
  healthcheck: 'Sprawdzanie działania nowej wersji…',
  rollback: 'Przywracanie poprzedniej wersji…',
}
const isBusy = (operation: Operation | null | undefined) => operation && !['succeeded', 'failed', 'rolled-back'].includes(operation.phase)

export function Updates() {
  const cache = useQueryClient()
  const [confirm, setConfirm] = useState<Candidate | null>(null)
  const status = useQuery({
    queryKey: key,
    queryFn: () => api<Status>('/admin/updates'),
    retry: false,
    refetchInterval: 3000,
    refetchIntervalInBackground: true,
  })
  const mutation = useMutation({
    mutationFn: (command: Action) => api<Operation>(
      '/admin/updates/' + command.action,
      command.action === 'settings' ? 'PUT' : 'POST',
      command.action === 'install' ? command.candidate : command.action === 'settings' ? { enabled: command.enabled } : undefined,
    ),
    onSuccess: () => {
      setConfirm(null)
      void cache.invalidateQueries({ queryKey: key })
    },
  })
  const data = status.data
  const awaiting = mutation.data && mutation.data.id !== data?.operation?.id &&
    status.dataUpdatedAt - mutation.submittedAt < 20000 ? mutation.data : null
  const operation = awaiting ?? data?.operation
  const busy = mutation.isPending || isBusy(operation)
  const disabled = !data?.online || busy || status.isError
  return (
    <>
      <section className="card">
        <h2>Wersja HomeScore</h2>
        {status.isPending && <p role="status">Odczytuję wersję…</p>}
        {data && (
          <dl className="maintenance-metrics">
            <div><dt>Obecna</dt><dd>{data.currentVersion}</dd>{data.currentCommit !== 'dev' && <small>{data.currentCommit.slice(0, 7)}</small>}</div>
            <div>
              <dt>Dostępna</dt>
              <dd>{data.available ? (
                <a className="maintenance-release" href={`https://github.com/Vencite/homescore/releases/tag/${encodeURIComponent(data.available.version)}`}>
                  {data.available.version} · Opis wydania
                </a>
              ) : '—'}</dd>
            </div>
            <div><dt>Ostatnie sprawdzenie</dt><dd>{maintenanceDate(data.checked)}</dd></div>
            <div><dt>Następne sprawdzenie</dt><dd>{maintenanceDate(data.next)}</dd></div>
          </dl>
        )}
        {status.error instanceof ApiError && ![502, 503, 504].includes(status.error.status) && (
          <p className="form-error" role="alert">{status.error.message}</p>
        )}
        {!status.isError && data && !data.online && <p role="status">Updater na hoście jest niedostępny.</p>}
        {operation && (operation.message || stages[operation.phase]) && (
          <p role={['failed', 'recovery-required', 'rolled-back'].includes(operation.phase) ? 'alert' : 'status'}
            className={['failed', 'recovery-required', 'rolled-back'].includes(operation.phase) ? 'form-error' : undefined}>
            {operation.message || stages[operation.phase]}
          </p>
        )}
        {data?.checkError && data.checkError !== operation?.message && <p className="form-error" role="alert">{data.checkError}</p>}
        {mutation.isError && <p className="form-error" role="alert">{errorMessage(mutation.error, 'Nie udało się potwierdzić żądania. Sprawdź stan operacji.')}</p>}
        <div className="sheet-actions maintenance-actions">
          <button type="button" disabled={disabled} onClick={() => mutation.mutate({ action: 'check' })}>Sprawdź teraz</button>
          <button type="button" className="primary-button" disabled={disabled || !data?.available} onClick={() => setConfirm(data?.available ?? null)}>
            Zaktualizuj teraz
          </button>
        </div>
      </section>
      {data && (
        <section className="card">
          <label className="updates-toggle">
            <input type="checkbox" checked={data.auto} disabled={disabled}
              onChange={(event) => mutation.mutate({ action: 'settings', enabled: event.target.checked })} />
            Automatyczne aktualizacje
          </label>
          <p className="maintenance-note">Instaluj dostępne wydania po okresowym sprawdzeniu.</p>
        </section>
      )}
      {confirm && (
        <Dialog title={`Zainstalować ${confirm.version}?`} onClose={() => setConfirm(null)} pending={mutation.isPending}>
          <div className="sheet-body">
            <p>HomeScore utworzy kopię zapasową. Podczas aktualizacji aplikacja będzie chwilowo niedostępna.</p>
            {mutation.isError && <p className="form-error" role="alert">{errorMessage(mutation.error, 'Sprawdź stan żądania.')}</p>}
            <div className="sheet-actions">
              <button data-initial-focus="true" disabled={mutation.isPending} onClick={() => setConfirm(null)}>Anuluj</button>
              <button className="primary-button" disabled={disabled || data?.available?.digest !== confirm.digest}
                onClick={() => mutation.mutate({ action: 'install', candidate: confirm })}>Zaktualizuj teraz</button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  )
}
