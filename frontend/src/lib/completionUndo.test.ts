import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setApiUser } from './api'
import { completionUndo } from './completionUndo'

test('undo deletes exactly the saved completion of the original actor', async (t) => {
  t.after(() => setApiUser(undefined))
  setApiUser('ola')
  const removed: string[] = []
  let undone = 0
  const run = completionUndo('completion-b', 'ola', async (id) => { removed.push(id) }, () => { undone++ })
  assert.equal(await run(), true)
  assert.deepEqual(removed, ['completion-b'])
  assert.equal(undone, 1)
})

test('undo after an account switch deletes nothing', async (t) => {
  t.after(() => setApiUser(undefined))
  setApiUser('marek')
  let removed = 0
  const run = completionUndo('completion-b', 'ola', async () => { removed++ }, () => {})
  assert.equal(await run(), true)
  assert.equal(removed, 0)
})

test('failed undo rejects so the toast can offer a retry', async (t) => {
  t.after(() => setApiUser(undefined))
  setApiUser('ola')
  const run = completionUndo('completion-b', 'ola', async () => { throw new Error('offline') }, () => {})
  await assert.rejects(run(), /offline/)
})
