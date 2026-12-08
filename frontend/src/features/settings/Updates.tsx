import { Timer, PackageCheck } from 'lucide-react'
import { SettingsRow } from '../../components/ui/SettingsRow'
import { useToast } from '../../lib/toast'
import { useTranslation } from 'react-i18next'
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
  queued: 'updates.accepted',
  checking: 'updates.checking',
  pulling: 'updates.pulling',
  backup: 'updates.backingUp',
  installing: 'updates.installing',
  healthcheck: 'updates.verifying',
  rollback: 'updates.rollingBack',
  succeeded: 'updates.succeeded',
  failed: 'updates.failed',
  'rolled-back': 'updates.rolledBack',
  'recovery-required': 'updates.recoveryRequired',
}
const isBusy = (operation: Operation | null | undefined) => operation && !['succeeded', 'failed', 'rolled-back'].includes(operation.phase)

export function Updates() {
  const { t } = useTranslation()
  const notify = useToast()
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
    onSuccess: (_, command) => {
      if (command.action === 'check') notify({ text: t('updates.accepted'), variant: 'info' })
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
        <h2><PackageCheck aria-hidden="true" />{t('updates.version')}</h2>
        {status.isPending && <p role="status">{t('updates.reading')}</p>}
        {data && (
          <dl className="maintenance-metrics">
            <div><dt>{t('updates.current')}</dt><dd>{data.currentVersion}</dd>{data.currentCommit !== 'dev' && <small>{data.currentCommit.slice(0, 7)}</small>}</div>
            <div>
              <dt>{t('updates.available')}</dt>
              <dd>{data.available ? (
                <a className="maintenance-release" href={`https://github.com/Vencite/homescore/releases/tag/${encodeURIComponent(data.available.version)}`}>
                  {data.available.version} {' ' + t('updates.releaseNotes')}
                </a>
              ) : '—'}</dd>
            </div>
            <div><dt>{t('updates.lastCheck')}</dt><dd>{maintenanceDate(data.checked)}</dd></div>
            <div><dt>{t('updates.nextCheck')}</dt><dd>{maintenanceDate(data.next)}</dd></div>
          </dl>
        )}
        {status.error instanceof ApiError && ![502, 503, 504].includes(status.error.status) && (
          <p className="form-error" role="alert">{errorMessage(status.error, t('updates.readFailed'))}</p>
        )}
        {!status.isError && data && !data.online && <p role="status">{t('updates.unavailable')}</p>}
        {operation && (operation.message || stages[operation.phase]) && (
          <p role={['failed', 'recovery-required', 'rolled-back'].includes(operation.phase) ? 'alert' : 'status'}
            className={['failed', 'recovery-required', 'rolled-back'].includes(operation.phase) ? 'form-error' : undefined}>
            {stages[operation.phase] ? t(stages[operation.phase]) : operation.message}
          </p>
        )}
        {data?.checkError && data.checkError !== operation?.message && <p className="form-error" role="alert">{t('updates.checkFailed')}</p>}
        {mutation.isError && <p className="form-error" role="alert">{errorMessage(mutation.error, t('updates.unconfirmed'))}</p>}
        {data && <SettingsRow icon={Timer} title={t('updates.automatic')} description={t('updates.automaticHint')}>
          <label className="settings-toggle"><input type="checkbox" aria-label={t('updates.automatic')} checked={data.auto} disabled={disabled}
            onChange={event => mutation.mutate({ action: 'settings', enabled: event.target.checked })} /></label>
        </SettingsRow>}
        <div className="sheet-actions maintenance-actions">
          <button type="button" disabled={disabled} onClick={() => mutation.mutate({ action: 'check' })}>{t('updates.checkNow')}</button>
          <button type="button" className="primary-button" disabled={disabled || !data?.available} onClick={() => setConfirm(data?.available ?? null)}>
            {t('updates.updateNow')}
          </button>
        </div>
      </section>
      {confirm && (
        <Dialog title={t('updates.installVersion', { version: confirm.version })} onClose={() => setConfirm(null)} pending={mutation.isPending}>
          <div className="sheet-body">
            <p>{t('updates.downtime')}</p>
            {mutation.isError && <p className="form-error" role="alert">{errorMessage(mutation.error, t('updates.checkStatus'))}</p>}
            <div className="sheet-actions">
              <button data-initial-focus="true" disabled={mutation.isPending} onClick={() => setConfirm(null)}>{t('common.cancel')}</button>
              <button className="primary-button" disabled={disabled || data?.available?.digest !== confirm.digest}
                onClick={() => mutation.mutate({ action: 'install', candidate: confirm })}>{t('updates.updateNow')}</button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  )
}
