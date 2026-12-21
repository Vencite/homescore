import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { QueryState } from '../../components/ui/JournalRows'
import { api, errorMessage } from '../../lib/api'

const kinds = ['reminderDone', 'goalReached', 'progress', 'behind', 'activity', 'suggestions', 'goalClose', 'weeklySummary'] as const
type Preferences = Record<typeof kinds[number], boolean> & { suggestionsHour: number }
const hours = Array.from({ length: 14 }, (_, index) => index + 8)

export function NotificationTypes({ user }: { user: string }) {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const key = ['push', user, 'preferences']
  const query = useQuery({ queryKey: key, queryFn: () => api<Preferences>('/push/preferences') })
  const save = useMutation({
    mutationFn: (patch: Partial<Preferences>) => api<Preferences>('/push/preferences', 'PATCH', patch),
    onMutate: async (patch) => {
      await cache.cancelQueries({ queryKey: key })
      cache.setQueryData<Preferences>(key, (current) => current && { ...current, ...patch })
    },
    onSettled: () => cache.invalidateQueries({ queryKey: key }),
  })
  if (!query.data) return <QueryState failed={query.isError} retry={query.refetch} />
  const preferences = query.data
  return <section className="card settings-page">
    <h2>{t('push.types')}</h2>
    <p>{t('push.typesSummary')}</p>
    {kinds.map((kind) => <div key={kind} className="field">
      <label>
        <input type="checkbox" checked={preferences[kind]}
          onChange={(event) => save.mutate({ [kind]: event.target.checked })} />
        <span className="row-copy"><strong>{t('push.kind.' + kind)}</strong><small>{t('push.hint.' + kind)}</small></span>
      </label>
      {kind === 'suggestions' && preferences.suggestions && <label>
        {t('push.suggestionsHour')}
        <select value={preferences.suggestionsHour}
          onChange={(event) => save.mutate({ suggestionsHour: Number(event.target.value) })}>
          {hours.map((hour) => <option key={hour} value={hour}>{hour}:00</option>)}
        </select>
      </label>}
    </div>)}
    {save.isError && <p className="form-error" role="alert">{errorMessage(save.error, t('push.failed'))}</p>}
  </section>
}
