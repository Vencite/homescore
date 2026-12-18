import { AvatarSelector } from '../../components/ui/AvatarSelector'
import { useId, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { addDays, format, parseISO } from 'date-fns'
import { Bell, Check, Plus, Send, Inbox } from 'lucide-react'
import { Dialog } from '../../components/ui/Dialog'
import { OverflowMenu } from '../../components/ui/OverflowMenu'
import { QueryState } from '../../components/ui/JournalRows'
import { CompletionSheet } from '../completions/CompletionSheet'
import { api, errorMessage } from '../../lib/api'
import { displayDate } from '../../lib/calendar'
import { useReminder, useReminderPages, type Reminder } from '../../lib/reminders'
import { rankCatalog } from '../../lib/taskSearch'
import { useHouseholdMembers } from '../../lib/taskLogs'
import { useTasks } from '../../lib/tasks'
import { useToast } from '../../lib/toast'
import { formatPoints, useScores } from '../../lib/weekScore'

type Props = { householdId: string; actor: string }
type Draft = { kind: Reminder['kind']; text: string; task: string; note: string; due: string }

function useReminderAction() {
  const { t } = useTranslation()
  const cache = useQueryClient()
  const notify = useToast()
  const lock = useRef(false)
  const [busy, setBusy] = useState(false)
  async function run(path: string, method: string, body?: object, success = 'reminders.saved') {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    try {
      await api(path, method, body)
      void cache.invalidateQueries({ queryKey: ['reminders'] })
      notify({ text: t(success) })
      return true
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, run }
}

export function ReminderComposer({ householdId, actor, onClose }: Props & { onClose: () => void }) {
  const { t } = useTranslation()
  const members = useHouseholdMembers(householdId)
  const eligible = members.data?.filter((member) => member.active && member.user !== actor) ?? []
  const [recipient, setRecipient] = useState('')
  const selectedRecipient = recipient || (eligible.length === 1 ? eligible[0].user : '')
  const action = useReminderAction()
  const keys = useRef(new Map<string, string>())
  return (
    <ReminderForm heading={t('reminders.new')} householdId={householdId} busy={action.busy} onClose={onClose}
      extraDirty={Boolean(recipient)} before={(
        <div className="field member-control inline-field">
          {t('reminders.recipient')}
          <AvatarSelector members={eligible} value={selectedRecipient} onChange={setRecipient}
            label={t('reminders.recipient')} empty={t('completion.chooseRecipient')} />
        </div>
      )}
      disabled={!eligible.some((member) => member.user === selectedRecipient)}
      save={async (draft) => {
        const payload = { ...draft, recipient: selectedRecipient }
        const identity = JSON.stringify(payload)
        const key = keys.current.get(identity) ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, '0')).join('')
        keys.current.set(identity, key)
        return action.run('/reminders', 'POST', { ...payload, idempotency_key: key }, 'reminders.sentToast')
      }}
    />
  )
}

function ReminderForm({ heading, householdId, busy, onClose, before, extraDirty, disabled, item, save }: {
  heading: string; householdId: string; busy: boolean; onClose: () => void; before?: React.ReactNode
  extraDirty?: boolean; disabled?: boolean; item?: Reminder; save: (draft: Draft) => Promise<boolean>
}) {
  const { t } = useTranslation()
  const [initial] = useState<Draft>(() => ({
    kind: item?.kind ?? 'text', text: item?.kind === 'text' ? item.text : '', task: item?.task ?? '', note: item?.note ?? '', due: item?.due ?? '',
  }))
  const [draft, setDraft] = useState(initial)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [discard, setDiscard] = useState(false)
  const formId = useId()
  const tasks = useTasks(householdId, false, { enabled: draft.kind === 'catalogue' })
  const catalogue = (tasks.data ?? []).filter((task) => task.is_active && !task.archived_at)
  const options = search.trim() ? rankCatalog(catalogue, search) : catalogue.slice(0, 4)
  const selected = catalogue.find(({ id }) => id === draft.task)
  const chosen = selected?.name ?? (item?.task && item.task === draft.task ? item.text : '')
  const dirty = extraDirty || draft !== initial
  const canSend = draft.kind === 'text' ? Boolean(draft.text.trim()) : Boolean(selected || (item?.task && item.task === draft.task))
  function update(patch: Partial<Draft>) {
    setDraft((value) => ({ ...value, ...patch }))
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSend || disabled || busy) return
    setError('')
    try {
      const payload = draft.kind === 'text' ? { ...draft, text: draft.text.trim(), task: '', note: '' } : { ...draft, text: '', note: draft.note.trim() }
      if (await save(payload)) onClose()
    } catch (failure) {
      setError(errorMessage(failure, t('reminders.saveFailed')))
    }
  }
  const action = <button type="submit" form={item ? undefined : formId} className="primary-button" disabled={busy || disabled || !canSend}>
    {!item && <Send aria-hidden="true" />}{t(busy ? 'common.saving' : item ? 'common.saveChanges' : 'reminders.send')}
  </button>
  const form = (
    <form id={formId} className={item ? 'reminder-form inline-task-form' : 'sheet-body reminder-form'} onSubmit={submit}
      data-inline-draft={item ? (busy ? 'pending' : dirty ? 'dirty' : 'clean') : undefined}>
      {before}
      <div className="segments segments-wide">
        {(['text', 'catalogue'] as const).map((kind) => <button key={kind} type="button" aria-pressed={draft.kind === kind}
          onClick={() => update({ kind })}>{t('reminders.mode.' + kind)}</button>)}
      </div>
      {draft.kind === 'text' ? (
        <label>{t('reminders.text')}<textarea autoFocus={Boolean(item)} required maxLength={500} rows={3} value={draft.text} onChange={(e) => update({ text: e.target.value })} /></label>
      ) : (
        <>
          <label>{t('completion.searchTask')}<input autoFocus={Boolean(item)} type="search" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
          {tasks.isPending || tasks.isError ? <QueryState failed={tasks.isError} retry={tasks.refetch} /> : options.length ? (
            <ul className="reminder-options" aria-label={t('completion.searchTask')}>
              {options.map((task) => <li key={task.id}>
                <button className="reminder-option" type="button" aria-pressed={draft.task === task.id} onClick={() => update({ task: task.id })}>
                  <span className="row-copy">
                    <strong>{task.name}</strong>
                    <small>{[task.expand?.room?.name, formatPoints(task.points) + ' ' + t('common.pointUnit')].filter(Boolean).join(' · ')}</small>
                  </span>
                  <Check aria-hidden="true" />
                </button>
              </li>)}
            </ul>
          ) : <p>{t(catalogue.length ? 'completion.noMatchingTasks' : 'catalog.emptyTasks')}</p>}
          {draft.task && !selected && <p className="field-error">{chosen || t('errors.reminder_task_unavailable')}</p>}
          <label>{t('reminders.note')}<input maxLength={500} value={draft.note} onChange={(e) => update({ note: e.target.value })} /></label>
        </>
      )}
      <label>{t('reminders.due')}<input type="date" value={draft.due} onChange={(e) => update({ due: e.target.value })} /></label>
      {error && <p role="alert" className="form-error">{error}</p>}
      {item && <div className="sheet-actions">
        <button type="button" disabled={busy} onClick={() => dirty ? setDiscard(true) : onClose()}>{t('common.cancel')}</button>
        {action}
      </div>}
      {discard && <Dialog title={t('dialog.discardTitle')} onClose={() => setDiscard(false)}>
        <div className="sheet-body">
          <button type="button" onClick={() => setDiscard(false)}>{t('dialog.keepEditing')}</button>
          <button type="button" className="danger" onClick={onClose}>{t('dialog.discard')}</button>
        </div>
      </Dialog>}
    </form>
  )
  return item ? form : <Dialog title={heading} onClose={onClose} pending={busy} dirty={dirty} compact fullScreen
    footer={() => action}>{form}</Dialog>
}

export function ReminderRows({ householdId, actor, items, compact = false, onOpen }: Props & {
  items: Reminder[]; compact?: boolean; onOpen?: (item: Reminder) => void
}) {
  const { t } = useTranslation()
  const today = useScores().data?.today
  const action = useReminderAction()
  const cache = useQueryClient()
  const notify = useToast()
  const [edit, setEdit] = useState<Reminder>()
  const [complete, setComplete] = useState<Reminder>()
  const [cancel, setCancel] = useState<Reminder>()
  function transition(item: Reminder, type: 'cancel' | 'resolve', outcome?: string) {
    return action.run('/reminders/' + encodeURIComponent(item.id) + '/' + type, 'POST', outcome ? { outcome } : undefined,
      type === 'cancel' ? 'reminders.cancelledToast' : outcome === 'done' ? 'reminders.doneToast' : 'reminders.dismissedToast')
      .catch((failure) => {
        void cache.invalidateQueries({ queryKey: ['reminders'] })
        notify({ text: errorMessage(failure, t('reminders.saveFailed')), variant: 'error' })
        return false
      })
  }
  const visible = edit && !items.some(({ id }) => id === edit.id) ? [...items, edit] : items
  return (
    <>
      <ul className="reminder-list">
        {visible.map((item) => {
          const pending = item.status === 'pending'
          const received = item.recipient === actor
          const linkable = item.kind === 'catalogue' && item.taskAvailable && item.task
          return edit?.id === item.id ? <li className="inline-task-editor" key={item.id}>
            <ReminderForm item={edit} heading={t('common.edit')} householdId={householdId} busy={action.busy} onClose={() => {
              setEdit(undefined)
              requestAnimationFrame(() => document.getElementById('edit-reminder-' + item.id)?.focus())
            }}
              save={(draft) => action.run('/reminders/' + encodeURIComponent(item.id), 'PATCH', draft)} />
          </li> : (
            <li className="journal-row" key={item.id}>
              <div className="row-copy">
                {onOpen ? <button className="link reminder-title" onClick={() => onOpen(item)}>{item.text}</button> : <h3>{item.text}</h3>}
                <p>{received ? item.senderName : item.recipientName}
                  {item.due && <> · <span className={pending && today && item.due < today ? 'reminder-overdue' : undefined}>
                    {item.due === today ? t('date.today') : today && item.due === format(addDays(parseISO(today), 1), 'yyyy-MM-dd') ? t('reminders.tomorrow') : displayDate(item.due)}
                  </span></>}
                  {!pending && ' · ' + t('reminders.status.' + item.status)}
                </p>
                {!compact && item.note && <p>{item.note}</p>}
                {!compact && !received && <p>{displayDate((item.resolved ?? item.created).slice(0, 10))}</p>}
                {item.cancellationReason === 'catalog_task_deleted' && <p>{t('catalogueDeletion.reminderCancelled')}</p>}
                {!compact && pending && item.kind === 'catalogue' && !item.taskAvailable && <p>{t('errors.reminder_task_unavailable')}</p>}
              </div>
              {!compact && pending && received && (item.kind === 'text' || linkable) && (
                <button type="button" className="add-icon" disabled={action.busy} aria-label={t(item.kind === 'text' ? 'reminders.doneAction' : 'completion.logNamed', { name: item.text })}
                  onClick={() => item.kind === 'text' ? void transition(item, 'resolve', 'done') : setComplete(item)}>
                  {item.kind === 'text' ? <Check /> : <Plus />}
                </button>
              )}
              {!compact && pending && (
                <OverflowMenu label={t('catalog.moreFor', { name: item.text })} triggerId={'edit-reminder-' + item.id}>
                  {close => <>
                    {!received && <button type="button" disabled={Boolean(edit)} onClick={() => {
                      close()
                      setEdit(item)
                    }}>{t('common.edit')}</button>}
                    <button type="button" disabled={action.busy} onClick={() => {
                      close()
                      if (received) void transition(item, 'resolve', 'dismissed')
                      else setCancel(item)
                    }}>{t(received ? 'reminders.dismiss' : 'reminders.cancelRequest')}</button>
                  </>}
                </OverflowMenu>
              )}
            </li>
          )
        })}
      </ul>
      {complete?.task && <CompletionSheet householdId={householdId} request={{ id: complete.id, task: complete.task, text: complete.text }} onClose={() => setComplete(undefined)} />}
      {cancel && <Dialog title={t('reminders.cancelRequest')} pending={action.busy} onClose={() => setCancel(undefined)}>
        <div className="sheet-body">
          <p>{cancel.text}</p>
          <div className="sheet-actions">
            <button disabled={action.busy} onClick={() => setCancel(undefined)}>{t('common.close')}</button>
            <button className="danger" disabled={action.busy} onClick={async () => {
              if (await transition(cancel, 'cancel')) setCancel(undefined)
            }}>{t('reminders.cancelRequest')}</button>
          </div>
        </div>
      </Dialog>}
    </>
  )
}

export function RemindersView({ householdId, actor, id, onInbox }: Props & { id?: string; onInbox: () => void }) {
  const { t } = useTranslation()
  const [direction, setDirection] = useState<'received' | 'sent'>('received')
  const [history, setHistory] = useState(false)
  const query = useReminderPages(actor, direction, history ? 'history' : 'pending')
  const detail = useReminder(actor, id)
  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const pending = query.data?.pages[0]?.pending
  function changeDirection(next: typeof direction) {
    if (next === direction || document.querySelector('[data-inline-draft="pending"]')) return
    if (!document.querySelector('[data-inline-draft="dirty"]') || window.confirm(t('dialog.discardSummary'))) setDirection(next)
  }
  if (id) return <section className="card">
    <button className="link" onClick={onInbox}>{t('reminders.inboxLink')}</button>
    {detail.data ? <ReminderRows householdId={householdId} actor={actor} items={[detail.data]} /> : <QueryState failed={detail.isError} retry={detail.refetch} />}
  </section>
  return (
    <section className="card">
      <div className="segments">
        <button type="button" aria-pressed={direction === 'received'} onClick={() => changeDirection('received')}>{t('reminders.received')}{pending !== undefined && ' (' + pending + ')'}</button>
        <button type="button" aria-pressed={direction === 'sent'} onClick={() => changeDirection('sent')}>{t('reminders.sent')}</button>
      </div>
      <label><input type="checkbox" checked={history} onChange={(event) => {
        if (document.querySelector('[data-inline-draft="pending"]')) return
        if (!document.querySelector('[data-inline-draft="dirty"]') || window.confirm(t('dialog.discardSummary'))) setHistory(event.target.checked)
      }} />{t('reminders.history')}</label>
      {!query.data ? <QueryState failed={query.isError} retry={query.refetch} /> : (
        <>
          {!items.length && <p>{t(history ? 'reminders.emptyHistory' : direction === 'sent' ? 'reminders.emptySent' : 'reminders.emptyInbox')}</p>}
          <ReminderRows key={direction + history} householdId={householdId} actor={actor} items={items} />
        </>
      )}
      {query.isFetchNextPageError && <p role="alert">{t('history.pageFailed')}</p>}
      {query.hasNextPage && <button disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('history.loadMore')}</button>}
    </section>
  )
}

export function ReminderDashboard({ householdId, actor, onOpen, onSend }: Props & { onOpen: (id?: string) => void; onSend: () => void }) {
  const { t } = useTranslation()
  const query = useReminderPages(actor, 'received', 'pending')
  const page = query.data?.pages[0]
  return (
    <section className="card">
      <header className="section-head">
        <h2><Inbox aria-hidden="true" />{t('reminders.received')}{page && ' (' + page.pending + ')'}</h2>
        <SendReminderButton householdId={householdId} actor={actor} dashboard onClick={onSend} />
      </header>
      {query.isError && !page ? <QueryState failed retry={query.refetch} /> : page?.items.length ? <ReminderRows householdId={householdId} actor={actor} items={page.items.slice(0, 3)} compact onOpen={(item) => onOpen(item.id)} /> : null}
      <button className="link" onClick={() => onOpen()}>{t('reminders.inboxLink')}</button>
    </section>
  )
}

export function SendReminderButton({ householdId, actor, dashboard, onClick }: Props & { dashboard: boolean; onClick: () => void }) {
  const { t } = useTranslation()
  const members = useHouseholdMembers(householdId)
  const eligible = members.data?.some(({ active, user }) => active && user !== actor)
  if (dashboard) return eligible ? <button className="icon-button" type="button" aria-label={t('reminders.dashboardSend')} onClick={onClick}>
    <Bell aria-hidden="true" />
  </button> : null
  return (
    <div>
      <button type="button" className="primary-button" disabled={!eligible} onClick={onClick}>
        <Bell aria-hidden="true" /> {t('reminders.new')}
      </button>
      {members.isSuccess && !eligible && <p>{t('reminders.noRecipient')}</p>}
      {members.isError && <QueryState failed retry={members.refetch} />}
    </div>
  )
}
