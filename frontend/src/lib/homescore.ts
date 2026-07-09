import type { AuthModel, RecordModel } from 'pocketbase'
import { pb } from './pocketbase'

const rememberLoginKey = 'homescore_remember_login'
const temporaryLoginKey = 'homescore_temporary_login'

export type AuthUser = RecordModel & {
  email: string
  name?: string
  avatar?: string
}

export type Household = RecordModel & {
  name: string
  created_by: string
}

export type HouseholdMember = RecordModel & {
  household: string
  user: string
  role: 'owner' | 'member'
  active: boolean
  expand?: {
    household?: Household
  }
}

export type SessionState = {
  user: AuthUser
  memberships: HouseholdMember[]
  household: Household | null
}

export function getAuthUser(): AuthUser | null {
  return pb.authStore.record as AuthUser | null
}

export function getUserAvatarUrl(user?: AuthUser | null): string | null {
  if (!user?.avatar) return null
  return pb.files.getURL(user, user.avatar, { thumb: '80x80f' })
}

export function shouldKeepStoredAuth() {
  return localStorage.getItem(rememberLoginKey) === '1' || sessionStorage.getItem(temporaryLoginKey) === '1'
}

export function setRememberLogin(remember: boolean) {
  localStorage.setItem(rememberLoginKey, remember ? '1' : '0')

  if (remember) {
    sessionStorage.removeItem(temporaryLoginKey)
  } else {
    sessionStorage.setItem(temporaryLoginKey, '1')
  }
}

export async function login(email: string, password: string, remember: boolean) {
  const auth = await pb.collection('users').authWithPassword<AuthUser>(email, password)
  setRememberLogin(remember)
  return auth.record
}

export function logout() {
  localStorage.removeItem(rememberLoginKey)
  sessionStorage.removeItem(temporaryLoginKey)
  pb.authStore.clear()
}

export async function refreshAuth() {
  if (!pb.authStore.isValid) {
    return null
  }

  try {
    const auth = await pb.collection('users').authRefresh<AuthUser>()
    return auth.record
  } catch {
    pb.authStore.clear()
    return null
  }
}

export async function updateUserProfile(
  userId: string,
  input: { name?: string; avatar?: File | null },
): Promise<AuthUser> {
  const data = new FormData()
  if (input.name !== undefined) data.set('name', input.name)
  if (input.avatar) data.set('avatar', input.avatar)
  return pb.collection('users').update<AuthUser>(userId, data)
}

export async function loadSession() {
  const user = getAuthUser()

  if (!user) {
    return null
  }

  const memberships = await pb.collection('household_members').getFullList<HouseholdMember>({
    filter: pb.filter('user = {:user} && active = true', { user: user.id }),
    expand: 'household',
    sort: 'created',
  })

  return {
    user,
    memberships,
    household: memberships[0]?.expand?.household ?? null,
  } satisfies SessionState
}

export async function createHousehold(name: string, user: AuthModel) {
  if (!user) {
    throw new Error('Brak zalogowanego użytkownika.')
  }

  const household = await pb.collection('households').create<Household>({
    name,
    created_by: user.id,
  })

  await pb.collection('household_members').create<HouseholdMember>({
    household: household.id,
    user: user.id,
    role: 'owner',
    active: true,
  })

  return household
}
