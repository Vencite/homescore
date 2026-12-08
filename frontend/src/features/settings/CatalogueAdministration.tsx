import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Archive, Download, DoorOpen, ListChecks, RotateCcw, Tag, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SettingsRow } from '../../components/ui/SettingsRow'
import { Dialog } from '../../components/ui/Dialog'
import { ApiError, api, errorMessage } from '../../lib/api'

const scopes = ['tasks', 'rooms', 'categories', 'all'] as const
type Scope = typeof scopes[number]
const scopeIcons = { tasks: ListChecks, rooms: DoorOpen, categories: Tag, all: RotateCcw }
type Impact = {
  tasks: number; archived_tasks: number; rooms: number; disabled_rooms: number
  categories: number; disabled_categories: number; detached_tasks: number
  recategorized_tasks: number; cancelled_reminders: number; coverage_links: number; cleared_exclusion: number
}

function ImpactCounts({ impact, scope }: { impact: Impact; scope: Scope }) {
  const { t } = useTranslation()
  return <ul>
    {(scope === 'tasks' || scope === 'all') && <li>{t('catalogueDeletion.counts.tasks', { active: impact.tasks - impact.archived_tasks, inactive: impact.archived_tasks })}</li>}
    {(scope === 'rooms' || scope === 'all') && <li>{t('catalogueDeletion.counts.rooms', { active: impact.rooms - impact.disabled_rooms, inactive: impact.disabled_rooms })}</li>}
    {(scope === 'categories' || scope === 'all') && <li>{t('catalogueDeletion.counts.categories', { active: impact.categories - impact.disabled_categories, inactive: impact.disabled_categories })}</li>}
    {(['detached_tasks', 'recategorized_tasks', 'cancelled_reminders', 'coverage_links', 'cleared_exclusion'] as const)
      .filter((key) => impact[key] > 0)
      .map((key) => <li key={key}>{t('catalogueDeletion.counts.' + key, { count: impact[key] })}</li>)}
  </ul>
}

export function CatalogueAdministration() {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const [scope, setScope] = useState<Scope>()
  const [typed, setTyped] = useState('')
  const [result, setResult] = useState<{ scope: Scope; impact: Impact }>()
  const phrase = t('catalogueDeletion.phrase')
  const preview = useMutation({
    mutationFn: (selected: Scope) => api<Impact & { token: string }>('/catalog/deletion/preview', 'POST', { scope: selected }),
  })
  const apply = useMutation({
    mutationFn: (input: { scope: Scope; token: string }) => api<Impact>('/catalog/deletion/apply', 'POST', input),
    onSuccess: async (impact, input) => {
      setScope(undefined)
      setResult({ scope: input.scope, impact })
      await cache.invalidateQueries()
    },
  })
  const load = (selected: Scope) => {
    setScope(selected)
    setTyped('')
    apply.reset()
    preview.mutate(selected)
  }
  const impact = preview.data
  const empty = impact && impact.tasks + impact.rooms + impact.categories === 0
  const stale = apply.error instanceof ApiError && apply.error.code === 'catalogue_preview_stale'
  return <div className="stack">
    <section className="card">
      <SettingsRow icon={Download} title={t('catalogueDeletion.exportTitle')}>
        <a className="nav-link" href="/api/tasks/csv?all=true" download>{t('catalogueDeletion.download')}</a>
      </SettingsRow>
      <SettingsRow icon={Archive} title={t('maintenance.backups')}>
        <a className="nav-link" href="/ustawienia/kopie-zapasowe">{t('catalogueDeletion.openBackups')}</a>
      </SettingsRow>
    </section>
    <section className="card">
      <h2><TriangleAlert aria-hidden="true" />{t('catalogueDeletion.destructive')}</h2>
      <p>{t('catalogueDeletion.preserved')}</p>
      <div>
        {scopes.map(value => <SettingsRow key={value} icon={scopeIcons[value]}
          title={t('catalogueDeletion.actions.' + value)} description={t('catalogueDeletion.shortEffects.' + value)}>
          <button type="button" className="danger" onClick={() => load(value)}>
            <Trash2 aria-hidden="true" />{t(value === 'all' ? 'catalogueDeletion.reset' : 'common.remove')}
          </button>
        </SettingsRow>)}
      </div>
    </section>
    {result && <div role="status">
      <p>{t('catalogueDeletion.committed')}</p>
      <ImpactCounts impact={result.impact} scope={result.scope} />
    </div>}
    {scope && <Dialog title={t('catalogueDeletion.actions.' + scope)} onClose={() => setScope(undefined)} pending={apply.isPending}>
      <div className="sheet-body">
        <p>{t('catalogueDeletion.preserved')}</p>
        <p>{t('catalogueDeletion.effects.' + scope)}</p>
        {preview.isPending && <p role="status">{t('catalogueDeletion.loading')}</p>}
        {impact && <ImpactCounts impact={impact} scope={scope} />}
        {empty && <p role="status">{t('catalogueDeletion.empty')}</p>}
        {impact && !empty && !stale && <label className="field">
          {t('catalogueDeletion.typePhrase', { phrase })}
          <input value={typed} onChange={(event) => setTyped(event.target.value)} disabled={apply.isPending} autoComplete="off" />
        </label>}
        {(preview.isError || apply.isError) && <p className="form-error" role="alert">
          {errorMessage(preview.error ?? apply.error, t('catalogueDeletion.failed'))}
        </p>}
        <div className="sheet-actions">
          <button type="button" disabled={apply.isPending} onClick={() => setScope(undefined)}>{t('common.cancel')}</button>
          {(preview.isError || stale) && <button type="button" onClick={() => load(scope)}>{t('catalogueDeletion.reload')}</button>}
          {impact && !empty && !stale && <button type="button" className="danger"
            disabled={typed !== phrase || apply.isPending}
            onClick={() => apply.mutate({ scope, token: impact.token })}>
            <Trash2 size={17} aria-hidden="true" />{t('catalogueDeletion.delete')}
          </button>}
        </div>
      </div>
    </Dialog>}
  </div>
}
