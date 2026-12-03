import { useToast } from '../lib/toast'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { SlidersHorizontal, MoreHorizontal } from 'lucide-react'
import { ActivityRow, QueryState } from '../components/ui/JournalRows'
import { FilterDrawer } from '../components/ui/FilterDrawer'
import { Dialog } from '../components/ui/Dialog'
import { CompletionSheet } from '../features/completions/CompletionSheet'
import { range, relativeDay } from '../lib/calendar'
import { AnchoredPopover } from '../components/ui/AnchoredPopover'
import { categoryName, useCategoriesAll, useRoomsAll } from '../lib/tasks'
import { rankTaskMatch } from '../lib/taskSearch'
import { errorMessage } from '../lib/api'
import { useHouseholdMembers, useTaskLogPages, useDeleteTaskLog, type TaskLog } from '../lib/taskLogs'
import { useScores, formatPoints } from '../lib/weekScore'
import { getUserDisplayName } from '../lib/userDisplay'

const defaultFilters = { from: '', to: '', room: '', category: '' }

export function HistoryView({ householdId, userId }: { householdId: string; userId: string }) {
  const { t } = useTranslation()
  const notify = useToast()
  const [user, setUser] = useState('')
  const [search, setSearch] = useState('')
  const [applied, setApplied] = useState(defaultFilters)
  const { from, to, room, category } = applied
  const [filters, setFilters] = useState(false)
  const [editing, setEditing] = useState<TaskLog | null>(null)
  const [removing, setRemoving] = useState<TaskLog | null>(null)
  const remove = useDeleteTaskLog()
  const members = useHouseholdMembers(householdId)
  const query = useTaskLogPages(householdId, { user, room, category, dateFrom: from, dateTo: to })
  const rooms = useRoomsAll(householdId)
  const categories = useCategoriesAll(householdId)
  const today = useScores().data?.today
  const logs = query.data?.pages.flat() ?? []
  const groups = new Map<string, TaskLog[]>()
  const roomNames = new Map(rooms.data?.map(({ id, name }) => [id, name]))
  const categoryNames = new Map(categories.data?.map((row) => [row.id, categoryName(row)]))
  for (const log of logs) {
    const ref = log.expand?.task?.expand
    if (ref?.room && !roomNames.has(ref.room.id)) roomNames.set(ref.room.id, ref.room.name)
    if (ref?.category && !categoryNames.has(ref.category.id)) categoryNames.set(ref.category.id, ref.category.name)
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
  return (
    <div className="card">
      <div className="toolbar">
        <input
          aria-label={t('history.search')}
          type="search"
          placeholder={t('history.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button onClick={() => setFilters(true)}>
          <SlidersHorizontal /> {' ' + t('common.filters')}{count ? ' (' + count + ')' : ''}
        </button>
      </div>
      <select className="history-member-select" aria-label={t('common.members')} value={user} onChange={(event) => setUser(event.target.value)}>
        <option value="">{t('common.everyone')}</option>
        {members.data?.map(m => <option key={m.user} value={m.user}>
          {m.user === userId ? t('common.me') : getUserDisplayName(m.expand?.user, t('common.member'))}
        </option>)}
      </select>
      <div className="segments history-member-tabs">
        <button aria-pressed={!user} onClick={() => setUser('')}>
          {t('common.everyone')}
        </button>
        {members.data?.map((m) => (
          <button key={m.user} aria-pressed={user === m.user} onClick={() => setUser(m.user)}>
            {m.user === userId ? t('common.me') : getUserDisplayName(m.expand?.user, t('common.member'))}
          </button>
        ))}
      </div>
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
                      log.user === userId && (
                        <AnchoredPopover trigger={<MoreHorizontal />} label={t('catalog.moreFor', { name: log.task_name_snapshot })} iconOnly>
                          {(close) => (
                            <>
                              <button onClick={() => { close(); setEditing(log) }}>{t('history.correct')}</button>
                              <button onClick={() => { close(); remove.reset(); setRemoving(log) }}>{t('common.remove')}</button>
                            </>
                          )}
                        </AnchoredPopover>
                      )
                    }
                  >
                    <details className="entry-details">
                      <summary>{t('history.details')}</summary>
                      <p>{t('completion.accountingWeek')}{' '} {range(log.week_start)}</p>
                      {log.note && <p>{log.note}</p>}
                      {log.expand?.task?.expand?.category && <p>{log.expand.task.expand.category.name}</p>}
                    </details>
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
      {filters && (
        <FilterDrawer
          title={t('history.filters')} value={applied} defaults={defaultFilters}
          applyLabel={t('history.show')} onApply={setApplied} onClose={() => setFilters(false)}
        >
          {({ from, to, room, category }, update) => (
            <>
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
                    {[...roomNames].map(([id, name]) => (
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
                    {[...categoryNames].map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
            </>
          )}
        </FilterDrawer>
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
  )
}
