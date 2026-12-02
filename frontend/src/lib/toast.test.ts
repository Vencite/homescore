import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enqueueToast, type ToastInput } from './toast'

test('latest feedback stays visible and equal completions retain distinct undo actions', () => {
  const action = { label: 'Undo', run: async () => true }
  let queue: ToastInput[] = [
    { operation: 'a', text: 'Completed', action },
    { operation: 'b', text: 'Completed', action },
  ]
  assert.equal(enqueueToast(queue, { ...queue[0] }), queue)
  for (let i = 0; i < 10; i++) queue = enqueueToast(queue, { text: 'Error ' + i, variant: 'error' })
  queue = enqueueToast(queue, { text: 'Saved' })
  assert.deepEqual(queue.map(({ operation, text }) => operation ?? text), ['a', 'b', 'Saved'])
})
