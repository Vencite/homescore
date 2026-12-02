import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { SlidersHorizontal, Trash2 } from 'lucide-react'
import { ActivityRow, QueryState } from '../components/ui/JournalRows'
import { Dialog } from '../components/ui/Dialog'
import { CompletionSheet } from '../features/completions/CompletionSheet'
import { monday, range, relativeDay } from '../lib/calendar'
import { errorMessage } from '../lib/api'
import { useHouseholdMembers, useTaskLogs, useDeleteTaskLog, type TaskLog } from '../lib/taskLogs'
import { useScores, formatPoints } from '../lib/weekScore'
import { getUserDisplayName } from '../lib/userDisplay'

export function HistoryView({ householdId, userId }: { householdId: string; userId: string }) {
  const { t } = useTranslation()
  const [user, setUser] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [room, setRoom] = useState('')
  const [category, setCategory] = useState('')
  const [editing, setEditing] = useState<TaskLog | null>(null)
  const [removing, setRemoving] = useState<TaskLog | null>(null)
  const remove = useDeleteTaskLog()
  const members = useHouseholdMembers(householdId)
  const query = useTaskLogs(householdId)
  const today = useScores().data?.today
  const logs = query.data ?? []
  const groups = new Map<string, TaskLog[]>()
  const roomNames = new Map<string, string>()
  const categoryNames = new Map<string, string>()
  for (const log of logs) {
    const ref = log.expand?.task?.expand
    if (ref?.room) roomNames.set(ref.room.id, ref.room.name)
    if (ref?.category) categoryNames.set(ref.category.id, ref.category.name)
    if (
      (user && log.user !== user) ||
      (room && ref?.room?.id !== room) ||
      (category && ref?.category?.id !== category) ||
      (from && log.completed_at < from) ||
      (to && log.completed_at > to) ||
      !log.task_name_snapshot.toLocaleLowerCase('pl').includes(search.trim().toLocaleLowerCase('pl'))
    )
      continue
    const key = log.planned ? 'planned' : log.completed_at
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(log)
  }
  function clear() {
    setUser('')
    setSearch('')
    setFrom('')
    setTo('')
    setRoom('')
    setCategory('')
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
      <div className="segments">
        <button aria-pressed={!user} onClick={() => setUser('')}>
          {t('common.everyone')}
        </button>
        {members.data?.map((m) => (
          <button key={m.user} aria-pressed={user === m.user} onClick={() => setUser(m.user)}>
            {m.user === userId ? t('common.me') : getUserDisplayName(m.expand?.user, t('common.member'))}
          </button>
        ))}
      </div>
      {!query.isSuccess ? (
        <QueryState failed={query.isError} retry={query.refetch} />
      ) : groups.size === 0 ? (
        <p>
          {logs.length ? (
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
                        <button
                          className="icon-button delete-entry"
                          aria-label={t('history.deleteNamed', { name: log.task_name_snapshot })}
                          onClick={() => {
                            remove.reset()
                            setRemoving(log)
                          }}
                        >
                          <Trash2 />
                        </button>
                      )
                    }
                  >
                    {log.week_start !== monday(log.completed_at) && (
                      <p>{t('completion.accountingWeek')}{' '} {range(log.week_start)}</p>
                    )}
                    <details className="entry-details">
                      <summary>{log.user === userId ? t('common.more') : t('history.details')}</summary>
                      <p>{t('completion.accountingWeek')}{' '} {range(log.week_start)}</p>
                      {log.note && <p>{log.note}</p>}
                      {log.expand?.task?.expand?.category && <p>{log.expand.task.expand.category.name}</p>}
                      {log.user === userId && (
                        <div>
                          <button onClick={() => setEditing(log)}>{t('history.correct')}</button>{' '}
                        </div>
                      )}
                    </details>
                  </ActivityRow>
                ))}
              </ul>
            </section>
          ))
      )}
      {filters && (
        <Dialog title={t('history.filters')} onClose={() => setFilters(false)}>
          <div className="sheet-body">
            <label>
              {t('common.from')}
              <input type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              {t('common.to')}
              <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            <label>
              {t('common.room')}
              <select value={room} onChange={(e) => setRoom(e.target.value)}>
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
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">{t('common.all')}</option>
                {[...categoryNames].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <div className="sheet-actions">
              <button onClick={clear}>{t('common.clear')}</button>
              <button onClick={() => setFilters(false)}>{t('history.show')}</button>
            </div>
          </div>
        </Dialog>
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
                onClick={() => remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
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
