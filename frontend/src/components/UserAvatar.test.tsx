import assert from 'node:assert/strict'
import test from 'node:test'
import { UserAvatar } from './UserAvatar'
import type { AuthUser } from '../lib/homescore'
import { pb } from '../lib/pocketbase'

test('UserAvatar renders initials fallback with requested size', () => {
  const element = UserAvatar({
    user: {
      id: 'u1',
      collectionId: 'users',
      collectionName: 'users',
      email: 'martyna@example.com',
      name: 'Martyna Berezowska',
    } as AuthUser,
    size: 'md',
  }) as unknown as { props: { className: string; 'aria-label': string; children: { type: string; props: { children: string } } } }

  assert.equal(element.props.className, 'user-avatar user-avatar-md')
  assert.equal(element.props['aria-label'], 'Martyna Berezowska')
  assert.equal(element.props.children.type, 'span')
  assert.equal(element.props.children.props.children, 'MB')
})

test('UserAvatar renders image when avatar url exists', () => {
  const originalGetURL = pb.files.getURL
  pb.files.getURL = (() => 'http://cdn.local/avatar.webp') as typeof pb.files.getURL

  try {
    const element = UserAvatar({
      user: {
        id: 'u1',
        collectionId: 'users',
        collectionName: 'users',
        email: 'martyna@example.com',
        name: 'Martyna Berezowska',
        avatar: 'avatar.webp',
      } as AuthUser,
      fallbackLabel: 'Domownik',
    }) as unknown as { props: { className: string; children: { type: string } } }

    assert.equal(element.props.className, 'user-avatar user-avatar-sm')
    assert.equal(element.props.children.type, 'img')
  } finally {
    pb.files.getURL = originalGetURL
  }
})
