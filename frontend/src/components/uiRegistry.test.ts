import assert from 'node:assert/strict'
import test from 'node:test'
import { Wallet } from 'lucide-react'
import { available, destinations, ordered, quickActions, resolveDestination, widgets, type Choice } from '../features/appearance/modules'
import manifest from '../features/appearance/uiManifest.json'

test('registry IDs and context actions match the preference contract', () => {
  assert.deepEqual(Object.keys(destinations), manifest.destinations)
  assert.deepEqual(Object.keys(quickActions), manifest.actions)
  assert.deepEqual(Object.keys(widgets), manifest.widgets)
  for (const entry of Object.values(destinations)) {
    if ('contextAction' in entry) assert.ok(entry.contextAction in quickActions)
  }
  assert.equal(new Set(Object.values(destinations).map(entry => entry.path)).size, manifest.destinations.length)
})

test('new registrations appear in the choices without altering pinned order or role access', () => {
  const sample: Record<string, Choice> = { ...destinations,
    sample: { label: 'Sample', icon: Wallet },
    admin: { label: 'Admin', icon: Wallet, ownerOnly: true },
  }
  assert.ok(available(sample, 'member').some(([id]) => id === 'sample'))
  assert.ok(!available(sample, 'member').some(([id]) => id === 'admin'))
  assert.ok(available(sample, 'owner').some(([id]) => id === 'admin'))
  assert.deepEqual(ordered(sample, ['expenses', 'old', 'home', 'admin'], 'member').map(([id]) => id), ['expenses', 'home'])
})

test('legacy aliases and hidden module deep links still resolve', () => {
  for (const path of ['/szybkie-punkty', '/pomieszczenia/example', '/ustawienia/zadania', '/zalegle'])
    assert.equal(resolveDestination(path, 'member'), destinations.tasks)
  assert.equal(resolveDestination('/przypomnienia/example', 'member'), destinations.reminders)
  assert.equal(resolveDestination('/wydatki', 'member'), destinations.expenses)
  assert.equal(resolveDestination('/ustawienia/wyglad', 'member'), 'settings')
  assert.equal(resolveDestination('/unknown', 'member'), destinations.home)
})
