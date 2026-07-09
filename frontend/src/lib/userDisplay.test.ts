import assert from 'node:assert/strict'
import test from 'node:test'
import type { AuthUser } from './homescore'
import {
  MEMBER_COLORS,
  getDisplayAvatarUrl,
  getInitials,
  getMemberColor,
  getUserDisplayName,
} from './userDisplay'

test('getUserDisplayName prefers trimmed name over email', () => {
  assert.equal(
    getUserDisplayName({ name: '  Martyna  ', email: 'martyna@example.com' }),
    'Martyna',
  )
})

test('getUserDisplayName falls back to email and custom label', () => {
  assert.equal(getUserDisplayName({ email: 'martyna@example.com' }), 'martyna@example.com')
  assert.equal(getUserDisplayName(null, 'Użytkownik'), 'Użytkownik')
})

test('getInitials builds initials from first two words', () => {
  assert.equal(getInitials('Jan Kowalski'), 'JK')
  assert.equal(getInitials('domownik'), 'd')
})

test('getMemberColor wraps through palette', () => {
  assert.equal(getMemberColor(0), MEMBER_COLORS[0])
  assert.equal(getMemberColor(MEMBER_COLORS.length), MEMBER_COLORS[0])
})

test('getDisplayAvatarUrl returns null when user has no avatar', () => {
  assert.equal(getDisplayAvatarUrl({ id: 'u1', email: 'a@b.c' } as AuthUser), null)
})
