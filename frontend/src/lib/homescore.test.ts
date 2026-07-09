import assert from 'node:assert/strict'
import test from 'node:test'
import { getUserAvatarUrl, updateUserProfile, type AuthUser } from './homescore'
import { pb } from './pocketbase'

test('getUserAvatarUrl returns null when avatar is missing', () => {
  assert.equal(getUserAvatarUrl({ id: 'u1', email: 'a@b.c' } as AuthUser), null)
})

test('getUserAvatarUrl uses PocketBase thumb url for avatar files', () => {
  const originalGetURL = pb.files.getURL
  const calls: unknown[] = []

  pb.files.getURL = ((record: AuthUser, filename: string, options?: unknown) => {
    calls.push({ record, filename, options })
    return 'http://cdn.local/avatar.webp'
  }) as typeof pb.files.getURL

  try {
    const user = { id: 'u1', email: 'a@b.c', avatar: 'photo.webp' } as AuthUser
    assert.equal(getUserAvatarUrl(user), 'http://cdn.local/avatar.webp')
    assert.deepEqual(calls, [{ record: user, filename: 'photo.webp', options: { thumb: '80x80f' } }])
  } finally {
    pb.files.getURL = originalGetURL
  }
})

test('updateUserProfile sends multipart name and avatar data', async () => {
  const originalCollection = pb.collection
  const avatar = new File(['avatar'], 'avatar.png', { type: 'image/png' })
  let capturedName = ''
  let capturedAvatar: FormDataEntryValue | null = null

  pb.collection = ((name: string) => {
    assert.equal(name, 'users')
    return {
      update: async (userId: string, data: FormData) => {
        assert.equal(userId, 'user-1')
        capturedName = String(data.get('name'))
        capturedAvatar = data.get('avatar')
        return { id: userId, email: 'user@example.com', name: capturedName, avatar: 'avatar.png' }
      },
    }
  }) as typeof pb.collection

  try {
    const result = await updateUserProfile('user-1', { name: 'Martyna', avatar })
    assert.equal(capturedName, 'Martyna')
    assert.ok(capturedAvatar)
    assert.equal((capturedAvatar as File).name, 'avatar.png')
    assert.equal(result.avatar, 'avatar.png')
  } finally {
    pb.collection = originalCollection
  }
})
