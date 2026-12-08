import { FilterLayout } from '../components/ui/FilterLayout'
import { useToast } from '../lib/toast'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'
import { ActivityRow, QueryState } from '../components/ui/JournalRows'
import { FilterDrawer } from '../components/ui/FilterDrawer'
import { Dialog } from '../components/ui/Dialog'
import { CompletionSheet } from '../features/completions/CompletionSheet'
import { range, relativeDay } from '../lib/calendar'
import { OverflowMenu } from '../components/ui/OverflowMenu'
import { AvatarSelector } from '../components/ui/AvatarSelector'
import { useHistoryFilters } from '../lib/historyFilters'
import { rankTaskMatch } from '../lib/taskSearch'
import { errorMessage } from '../lib/api'
import { useHouseholdMembers, useTaskLogPages, useDeleteTaskLog, type TaskLog } from '../lib/taskLogs'
import { useScores, formatPoints } from '../lib/weekScore'

const defaultFilters = { from: '', to: '', room: '', category: '' }

export function HistoryView({ householdId, userId }: { householdId: string; userId: string }) {
  const { t } = useTranslation()
  const notify = useToast()
  const [user, setUser] = useState('')
  const [search, setSearch] = useState('')
  const [applied, setApplied] = useState(defaultFilters)
  const { from, to, room, category } = applied
  const [filters, setFilters] = useState(false)
  const [expanded, setExpanded] = useState('')
  const [editing, setEditing] = useState<TaskLog | null>(null)
  const [removing, setRemoving] = useState<TaskLog | null>(null)
  const remove = useDeleteTaskLog()
  const members = useHouseholdMembers(householdId)
  const query = useTaskLogPages(householdId, { user, room, category, dateFrom: from, dateTo: to })
  const options = useHistoryFilters(householdId, filters)
  const today = useScores().data?.today
  const logs = query.data?.pages.flat() ?? []
  const groups = new Map<string, TaskLog[]>()
  for (const log of logs) {
    if (!rankTaskMatch({ name: log.task_name_snapshot }, search)) continue
    const key = log.planned ? 'planned' : log.completed_at
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(log)
  }
  function clear() {
    setUser('')
    setSearch('')
    setApplied(defaultFilters)
  }
  const count = [room, category, from, to].filter(Boolean).length
  const panel = filters && (
    <FilterDrawer
      title={t('history.filters')} value={applied} defaults={defaultFilters}
      applyLabel={t('history.show')} onApply={setApplied} onClose={() => setFilters(false)}
    >
      {({ from, to, room, category }, update) => (
        <>
            {(options.pending || options.failed) && <QueryState failed={options.failed} retry={options.retry} />}
            <label>
          {t('common.from')}
          <input type="date" max={to} value={from} onChange={(e) => update({ from: e.target.value })} />
            </label>
            <label>
          {t('common.to')}
          <input type="date" min={from} value={to} onChange={(e) => update({ to: e.target.value })} />
            </label>
            <label>
          {t('common.room')}
          <select value={room} onChange={(e) => update({ room: e.target.value })}>
            <option value="">{t('common.all')}</option>
            {options.rooms.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
            </label>
            <label>
          {t('common.category')}
          <select value={category} onChange={(e) => update({ category: e.target.value })}>
            <option value="">{t('common.all')}</option>
            {options.categories.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
            </label>
        </>
      )}
    </FilterDrawer>
  )
  const content = (
    <div className="stack">
      <div className="toolbar search-toolbar">
        <label className="search-field">
        <Search aria-hidden="true" />
        <input
          aria-label={t('history.search')}
          type="search"
          placeholder={t('history.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        </label>
        <div className="member-control">
        <AvatarSelector members={members.data ?? []} value={user} onChange={setUser}
          label={t('common.members')} empty={t('common.everyone')} all />
      </div>
        <button type="button" className="catalog-filter" aria-label={t('common.filters') + (count ? ' (' + count + ')' : '')}
          aria-expanded={filters} onClick={() => setFilters(!filters)}>
          <SlidersHorizontal aria-hidden="true" /><span>{t('common.filters')}</span>{count > 0 && <small aria-hidden="true">{count}</small>}
        </button>
      </div>
      <div className="card">
      {!query.data ? (
        <QueryState failed={query.isError} retry={query.refetch} />
      ) : groups.size === 0 ? (
        <p>
          {query.hasNextPage ? t('history.noLoadedMatches') : user || search || count ? (
            <>
              {t('history.noCompletions')}{' '} <button onClick={clear}>{t('history.clearFilters')}</button>
            </>
          ) : (
            t('history.empty')
          )}
        </p>
      ) : (
        [...groups.keys()]
          .sort((a, b) => (a === 'planned' ? 1 : b === 'planned' ? -1 : b.localeCompare(a)))
          .map((key) => (
            <section key={key}>
              <h2>{key === 'planned' ? t('completion.planned') : relativeDay(key, today)}</h2>
              <ul>
                {groups.get(key)!.map((log) => (
                  <ActivityRow
                    key={log.id}
                    log={log}
                    today={today}
                    action={
                      <OverflowMenu label={t('catalog.moreFor', { name: log.task_name_snapshot })}>
                        {close => <>
                          <button type="button" aria-expanded={expanded === log.id} onClick={() => {
                            setExpanded(expanded === log.id ? '' : log.id)
                            close()
                          }}>{t('history.details')}</button>
                          {log.user === userId && <>
                            <button onClick={() => { close(); setEditing(log) }}>{t('history.correct')}</button>
                            <button onClick={() => { close(); remove.reset(); setRemoving(log) }}>{t('common.remove')}</button>
                          </>}
                        </>}
                      </OverflowMenu>
                    }
                  >
                    {expanded === log.id && <div className="entry-details">
                      <p>{t('completion.accountingWeek')}{' '} {range(log.week_start)}</p>
                      {log.note && <p>{log.note}</p>}
                      {log.expand?.task?.expand?.category && <p>{log.expand.task.expand.category.name}</p>}
                    </div>}
                  </ActivityRow>
                ))}
              </ul>
            </section>
          ))
      )}
      {query.hasNextPage && (
        <button disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
          {t(query.isFetchingNextPage ? 'common.loading' : 'history.loadMore')}
        </button>
      )}
      {query.isFetchNextPageError && (
        <p role="alert">
          {t('history.pageFailed')}{' '}
          <button onClick={() => void query.refetch()}>{t('common.retryShort')}</button>
        </p>
      )}
      {editing && (
        <CompletionSheet householdId={householdId} entry={editing} onClose={() => setEditing(null)} />
      )}
      {removing && (
        <Dialog title={t('history.confirmRemove')} pending={remove.isPending} onClose={() => setRemoving(null)}>
          <div className="sheet-body">
            <p>
              {removing.task_name_snapshot} · {removing.completed_at} ·{' '}
              {formatPoints(removing.points_snapshot)} {' ' + t('common.pointUnit')}
            </p>
            {remove.isError && (
              <p role="alert">{errorMessage(remove.error, t('history.removeFailed'))}</p>
            )}
            <div className="sheet-actions">
              <button disabled={remove.isPending} onClick={() => setRemoving(null)}>
                {t('common.cancel')}
              </button>
              <button
                className="danger"
                disabled={remove.isPending}
                onClick={() => remove.mutate(removing.id, { onSuccess: () => { notify({ text: t('completion.removed') }); setRemoving(null) } })}
              >
                {t('history.remove')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      </div>
    </div>
  )
  return <FilterLayout panel={panel}>{content}</FilterLayout>
}
