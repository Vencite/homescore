import assert from 'node:assert/strict'
import test from 'node:test'
import { setApiUser } from './api'
import { createTaskLog } from './taskLogs'

test('ambiguous failures keep the key until the operation succeeds', async (t) => {
  const keys: string[] = []
  setApiUser('owner')
  t.after(() => setApiUser(undefined))
  t.mock.method(globalThis, 'fetch', async (_url: string, request: RequestInit) => {
    keys.push(JSON.parse(String(request.body)).idempotency_key)
    if (keys.length <= 2) throw new TypeError('Connection lost after request')
    return Response.json({ id: 'saved' })
  })

  await assert.rejects(createTaskLog({ task: 'windows' }), /Connection lost/)
  await createTaskLog({ task: 'windows' })
  await createTaskLog({ task: 'windows' })

  assert.equal(keys.length, 4)
  assert.ok(keys[0])
  assert.equal(keys[0], keys[1])
  assert.equal(keys[0], keys[2])
  assert.notEqual(keys[0], keys[3])
})
