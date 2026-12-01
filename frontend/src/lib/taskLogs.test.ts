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

test('early confirmation is explicit and survives retry of a lost response', async (t) => {
  const requests: { confirm_early: boolean; idempotency_key: string }[] = []
  setApiUser('owner')
  t.after(() => setApiUser(undefined))
  t.mock.method(globalThis, 'fetch', async (_url: string, request: RequestInit) => {
    requests.push(JSON.parse(String(request.body)))
    if (requests.length === 1) return Response.json({message:'Wykonano wczoraj'}, {status:422})
    if (requests.length <= 3) throw new TypeError('Connection lost')
    return Response.json({id:'confirmed'})
  })
  const input = { task: 'laundry' }
  await assert.rejects(createTaskLog(input), /Wykonano wczoraj/)
  await assert.rejects(createTaskLog(input, 'owner', true), /Connection lost/)
  await createTaskLog(input)
  assert.deepEqual(requests.map(r => r.confirm_early), [false,true,true,true])
  assert.equal(new Set(requests.slice(1).map(r => r.idempotency_key)).size, 1)
})
