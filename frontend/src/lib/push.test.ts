import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { decodeKey } from './push'

type Listener = (event: Record<string, unknown>) => void

function loadWorker(clients: object[] = []) {
  const listeners: Record<string, Listener> = {}
  const shown: { title: string; options: { body: string; data: { path: string } } }[] = []
  const opened: string[] = []
  const stored: string[] = []
  const self = {
    addEventListener: (type: string, listener: Listener) => { listeners[type] = listener },
    location: { origin: 'https://home.example.test' },
    registration: { showNotification: async (title: string, options: never) => { shown.push({ title, options }) } },
    clients: { matchAll: async () => clients, openWindow: async (path: string) => { opened.push(path) } },
    caches: { open: async () => ({ put: async (_: string, response: Response) => { stored.push(await response.text()) } }) },
  }
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL, Response, Date, JSON })
  async function run(type: string, event: object) {
    let work: unknown
    listeners[type]({ ...event, waitUntil: (value: unknown) => { work = value } })
    await work
  }
  return { run, shown, opened, stored }
}

test('decodes unpadded base64url keys', () => {
  assert.deepEqual([...decodeKey('-_8')], [251, 255])
})

test('every push shows a notification and keeps its target on this site', async () => {
  const worker = loadWorker()
  await worker.run('push', { data: { json: () => ({ title: 'Ala', body: 'Pranie', url: '/przypomnienia/1' }) } })
  await worker.run('push', { data: { json: () => { throw new Error('invalid') } } })
  await worker.run('push', { data: { json: () => ({ url: 'https://other.example.test/x' }) } })
  assert.deepEqual(worker.shown.map(({ title, options }) => [title, options.body, options.data.path]),
    [['Ala', 'Pranie', '/przypomnienia/1'], ['HomeScore', '', '/'], ['HomeScore', '', '/']])
})

test('a tap stores the target and reuses an open window', async () => {
  const notification = { close() {}, data: { path: '/przypomnienia/1' } }
  const closed = loadWorker()
  await closed.run('notificationclick', { notification })
  assert.deepEqual(closed.opened, ['/przypomnienia/1'])
  let focused = 0
  const messages: string[] = []
  const open = loadWorker([{ postMessage: ({ type }: { type: string }) => messages.push(type), focus: async () => { focused++ } }])
  await open.run('notificationclick', { notification })
  assert.deepEqual([open.opened.length, focused, messages], [0, 1, ['homescore-notification']])
  assert.equal((JSON.parse(open.stored[0]) as { path: string }).path, '/przypomnienia/1')
})
