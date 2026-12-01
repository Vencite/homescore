import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { UserAvatar } from './UserAvatar'

test('UserAvatar renders initials fallback with requested size', () => {
  const markup = renderToStaticMarkup(<UserAvatar user={{
    id: 'u1', email: 'martyna@example.com', name: 'Martyna Berezowska',
  }} size="md" />)

  assert.match(markup, /user-avatar user-avatar-md/)
  assert.match(markup, /aria-label="Martyna Berezowska"/)
  assert.match(markup, />MB</)
})

test('UserAvatar renders the versioned profile image', () => {
  const markup = renderToStaticMarkup(<UserAvatar user={{
    id: 'u1', email: 'martyna@example.com', avatar: 'avatar.webp',
  }} fallbackLabel="Domownik" />)

  assert.match(markup, /user-avatar user-avatar-sm/)
  assert.match(markup, /<img[^>]+src="\/api\/avatars\/u1\/avatar.webp"/)
})
