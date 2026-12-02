import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeTaskName, rankTaskMatch } from './taskSearch'

test('search folds Polish diacritics and whitespace while preserving task identity normalization', () => {
  const task = { name: 'Łóżko  pościelić', aliases: 'sypialnia', description: 'zmień prześcieradło' }
  assert.equal(rankTaskMatch(task, '  LOZKO   poscielic '), 5)
  assert.equal(rankTaskMatch(task, 'lozk'), 4)
  assert.equal(rankTaskMatch(task, 'poscielic lozko'), 3)
  assert.equal(rankTaskMatch(task, 'sypialnia'), 2)
  assert.equal(rankTaskMatch(task, 'lozko przescieradlo'), 1)
  assert.equal(rankTaskMatch(task, 'kuchnia'), 0)
  assert.equal(normalizeTaskName(task.name), 'łóżko pościelić')
})
