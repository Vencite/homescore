import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addToast,
  emptyToasts,
  layoutToasts,
  noticeDuration,
  removeToast,
  runToastAction,
  MAX_VISIBLE,
  type ToastInput,
  type ToastState,
} from './toast'

const undo = (label = 'Undo') => ({ label, run: async () => true })

function addMany(state: ToastState, inputs: ToastInput[]) {
  return inputs.reduce(addToast, state)
}

test('ten quick completions each keep a distinct undo action', () => {
  const state = addMany(emptyToasts, Array.from({ length: 10 }, (_, id) => ({
    operation: 'completion:' + id,
    text: 'Logged Kitchen',
    action: undo(),
  })))
  assert.equal(state.notices.length, 10)
  assert.equal(new Set(state.notices.map((notice) => notice.operation)).size, 10)
  const { visible, hiddenActions } = layoutToasts(state.notices, false)
  assert.equal(visible.length, 2)
  assert.equal(hiddenActions, 8)
})

test('the same operation is deduplicated and does not reset its timer', () => {
  const first = addToast(emptyToasts, { operation: 'completion:1', text: 'Logged', action: undo() })
  const again = addToast(first, { operation: 'completion:1', text: 'Logged', action: undo() })
  assert.equal(again, first)
})

test('different completions with identical text are not deduplicated', () => {
  const state = addMany(emptyToasts, [
    { operation: 'completion:1', text: 'Logged Kitchen', action: undo() },
    { operation: 'completion:2', text: 'Logged Kitchen', action: undo() },
  ])
  assert.equal(state.notices.length, 2)
})

test('plain messages are bounded and never starve later feedback', () => {
  const errors = addMany(emptyToasts, Array.from({ length: 20 }, (_, index) => ({
    text: 'Error ' + index,
    variant: 'error' as const,
  })))
  assert.ok(errors.notices.length <= 3)
  const state = addToast(errors, { text: 'Saved' })
  const texts = layoutToasts(state.notices, false).visible.map((notice) => notice.text)
  assert.equal(texts.at(-1), 'Saved')
})

test('persistent errors do not block success messages', () => {
  let state = emptyToasts
  for (let index = 0; index < 5; index++) state = addToast(state, { text: 'Error ' + index, variant: 'error' })
  assert.equal(noticeDuration({ text: 'Error', variant: 'error' }), null)
  state = addToast(state, { text: 'Saved' })
  assert.equal(layoutToasts(state.notices, false).visible.at(-1)?.text, 'Saved')
  assert.equal(layoutToasts(state.notices, false).visible.length, MAX_VISIBLE)
})

test('a new error stays visible while undo actions are waiting', () => {
  let state = addMany(emptyToasts, Array.from({ length: 5 }, (_, id) => ({
    operation: 'completion:' + id,
    text: 'Logged ' + id,
    action: undo(),
  })))
  state = addToast(state, { text: 'Save failed', variant: 'error' })
  const { visible, hiddenActions } = layoutToasts(state.notices, false)
  assert.ok(visible.length <= MAX_VISIBLE)
  assert.equal(hiddenActions, 4)
  assert.deepEqual(visible.map((notice) => notice.text), ['Logged 4', 'Save failed'])
})

test('collapsed view keeps undo actions reachable through the expand control', () => {
  const state = addMany(emptyToasts, Array.from({ length: 5 }, (_, id) => ({
    operation: 'completion:' + id,
    text: 'Logged ' + id,
    action: undo('Undo ' + id),
  })))
  const collapsed = layoutToasts(state.notices, false)
  assert.ok(collapsed.visible.length <= MAX_VISIBLE)
  assert.equal(collapsed.hiddenActions, 3)
  assert.equal(collapsed.visible.at(-1)?.text, 'Logged 4')
  const expanded = layoutToasts(state.notices, true)
  assert.equal(expanded.hiddenActions, 0)
  assert.deepEqual(
    expanded.visible.filter((notice) => notice.action).map((notice) => notice.text),
    ['Logged 0', 'Logged 1', 'Logged 2', 'Logged 3', 'Logged 4'],
  )
  assert.equal(expanded.visible.filter((notice) => !notice.action).length, 0)
})

test('undo actions expire only by time', () => {
  assert.equal(noticeDuration({ text: 'Logged', action: undo() }), 10_000)
  assert.equal(noticeDuration({ text: 'Saved' }), 4_500)
  assert.equal(noticeDuration({ text: 'Saved', variant: 'success' }), 4_500)
  assert.equal(noticeDuration({ text: 'Failed', variant: 'error' }), null)
})

test('failed undo reports failure and a retry can succeed', async () => {
  let attempts = 0
  const run = async () => ++attempts > 1
  assert.equal(await runToastAction(run), false)
  assert.equal(await runToastAction(run), true)
  assert.equal(attempts, 2)
  assert.equal(await runToastAction(async () => { throw new Error('offline') }), false)
})

test('dismissing a notice keeps the remaining undo actions', () => {
  const state = addMany(emptyToasts, [
    { operation: 'completion:1', text: 'One', action: undo() },
    { operation: 'completion:2', text: 'Two', action: undo() },
  ])
  const next = removeToast(state, state.notices[0].id)
  assert.deepEqual(next.notices.map((notice) => notice.operation), ['completion:2'])
  assert.equal(removeToast(next, 999), next)
})
