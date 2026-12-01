import test from 'node:test'
import assert from 'node:assert/strict'
import { monday, range, relativeDay } from './calendar'

test('week and relative labels use the selected server date across a year boundary', () => {
  assert.equal(monday('2027-01-03'), '2026-12-28')
  assert.equal(range('2026-12-28'), '28.12.2026 – 03.01.2027')
  assert.equal(relativeDay('2026-12-31','2027-01-01'), 'Wczoraj')
})
