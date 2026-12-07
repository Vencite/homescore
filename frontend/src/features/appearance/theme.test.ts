import assert from 'node:assert/strict'
import test from 'node:test'
import { resolvedTheme } from './theme'

test('theme choice follows the system only in system mode', () => {
  assert.equal(resolvedTheme('system', true), 'dark')
  assert.equal(resolvedTheme('system', false), 'light')
  assert.equal(resolvedTheme('light', true), 'light')
  assert.equal(resolvedTheme('dark', false), 'dark')
})
