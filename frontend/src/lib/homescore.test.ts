import assert from 'node:assert/strict'
import test from 'node:test'
import { getUserAvatarUrl, updateUserProfile } from './homescore'

test('getUserAvatarUrl returns null when avatar is missing', () => {
  assert.equal(getUserAvatarUrl({ id: 'u1', email: 'a@b.c' }), null)
})

test('getUserAvatarUrl builds a versioned same-origin URL', () => {
  assert.equal(getUserAvatarUrl({ id: 'u/1', email: 'a@b.c', avatar: 'photo.webp' }), '/api/avatars/u%2F1/photo.webp')
})

test('updateUserProfile sends a multipart request for the signed-in user', async (t) => {
  const avatar = new File(['avatar'], 'avatar.png', { type: 'image/png' })
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string, request: RequestInit) => {
    assert.equal(url, '/api/profile')
    assert.equal(request.method, 'PATCH')
    assert.ok(request.body instanceof FormData)
    assert.equal(request.body.get('name'), 'Martyna')
    assert.equal((request.body.get('avatar') as File).name, 'avatar.png')
    return Response.json(null)
  })
  await updateUserProfile({ name: 'Martyna', avatar })
  assert.equal(fetch.mock.callCount(), 1)
})
