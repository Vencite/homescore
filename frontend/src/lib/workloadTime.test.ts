import assert from 'node:assert/strict'
import test from 'node:test'
import { workloadTimeState } from './workloadTime'

test('workload distinguishes no tasks, unknown estimates, and known partial time', () => {
  assert.equal(workloadTimeState({ tasks: 0, unknown: 0 }), 'empty')
  assert.equal(workloadTimeState({ tasks: 5, unknown: 5 }), 'unknown')
  assert.equal(workloadTimeState({ tasks: 5, unknown: 2 }), 'partial')
  assert.equal(workloadTimeState({ tasks: 5, unknown: 0 }), 'complete')
})
