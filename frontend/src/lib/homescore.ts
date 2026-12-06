import type { Language } from '../locales/language'
import { api } from './api'

export type AuthUser = {
  id: string
  email: string
  name?: string
  avatar?: string | null
  locale?: Language
  role?: 'owner' | 'member'
}

export type SessionState = {
  user: AuthUser
  household: { id: string; name: string; locale?: Language }
}

export type AccountInput = {
  email: string
  password: string
  name: string
}

export function accountInput(form: FormData): AccountInput {
  return {
    name: String(form.get('name') ?? ''),
    email: String(form.get('email') ?? ''),
    password: String(form.get('password') ?? ''),
  }
}

export function getUserAvatarUrl(user?: AuthUser | null): string | null {
  if (!user?.avatar) return null
  return `/api/avatars/${encodeURIComponent(user.id)}/${encodeURIComponent(user.avatar)}`
}

export type GuestSession = { needsSetup: boolean; expense_currencies?: Record<string, number> }

export function loadSession() {
  return api<SessionState | GuestSession>('/session')
}

export function login(email: string, password: string, remember: boolean) {
  return api('/login', 'POST', { email, password, remember })
}

export function logout() {
  return api('/logout', 'POST')
}

export function setup(input: AccountInput & { household: string; locale: Language; expense_currency?: string }) {
  return api('/setup', 'POST', input)
}

export function addMember(input: AccountInput) {
  return api('/members', 'POST', input)
}

export function updateUserProfile(input: { name: string; avatar?: File | null }) {
  const data = new FormData()
  data.set('name', input.name)
  if (input.avatar) data.set('avatar', input.avatar)
  return api('/profile', 'PATCH', data)
}
