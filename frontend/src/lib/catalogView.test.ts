import assert from 'node:assert/strict'
import { test } from 'node:test'
import { groupRows, readCatalogView, sortCatalog, standardView } from './catalogView'
import type { Task } from './tasks'

test('view preferences reject old or corrupt values and keep supported settings', () => {
  assert.deepEqual(readCatalogView('{'), standardView)
  assert.deepEqual(readCatalogView('{"group":"owner"}'), standardView)
  const value = { ...standardView, group: 'category', density: 'compact' }
  assert.deepEqual(readCatalogView(JSON.stringify(value)), value)
})

test('groups keep same-label items distinct and retain every row', () => {
  const fixtures = [
    { id: 'a', label: 'Sypialnia', order: 2 },
    { id: 'b', label: 'Sypialnia', order: 1 },
    { id: 'a', label: 'Sypialnia', order: 2 },
    { id: '', label: 'Bez pokoju', order: Infinity },
  ]
  const groups = groupRows(fixtures, (row) => row, 'pl')
  assert.deepEqual(groups.map(({ id, rows }) => [id, rows.length]), [['b', 1], ['a', 2], ['', 1]])
})

test('descending duration appends missing values and points sort respects decimals', () => {
  const fixtures = [
    { id: 'unknown', estimated_minutes: 0, points: 2.5 },
    { id: 'short', estimated_minutes: 2, points: 1.5 },
    { id: 'long', estimated_minutes: 10, points: 2 },
  ] as Task[]
  assert.deepEqual(sortCatalog(fixtures, { ...standardView, sort: 'duration', direction: 'desc' }, 'pl').map(({ id }) => id), ['long', 'short', 'unknown'])
  assert.deepEqual(sortCatalog(fixtures, { ...standardView, sort: 'points' }, 'pl').map(({ id }) => id), ['short', 'long', 'unknown'])
})
