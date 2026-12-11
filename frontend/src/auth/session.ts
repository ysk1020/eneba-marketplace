// The login session: the token and the user it belongs to, kept in localStorage
// (docs/api.md explains why not a cookie). A tiny store outside React, so the API
// client can read the token and clear it on a 401 without a hook.

import { useSyncExternalStore } from 'react'
import type { User } from '../types/api'

export type Session = { token: string; user: User }

export const SESSION_STORAGE_KEY = 'keyshop.auth'

// localStorage can hold anything (an old format, a hand edit), so check the shape.
function parseSession(raw: string | null): Session | null {
  if (raw === null) return null
  try {
    const s: unknown = JSON.parse(raw)
    if (
      s &&
      typeof s === 'object' &&
      'token' in s &&
      typeof s.token === 'string' &&
      s.token !== '' &&
      'user' in s &&
      s.user &&
      typeof s.user === 'object' &&
      'email' in s.user &&
      typeof s.user.email === 'string'
    ) {
      return s as Session
    }
  } catch {
    // Not JSON: treat as logged out.
  }
  return null
}

let current: Session | null = parseSession(localStorage.getItem(SESSION_STORAGE_KEY))
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export function getSession(): Session | null {
  return current
}

export function setSession(session: Session): void {
  current = session
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
  emit()
}

// Logout. There's no server-side logout: the token just stops being sent.
export function clearSession(): void {
  if (current === null) return
  current = null
  localStorage.removeItem(SESSION_STORAGE_KEY)
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Logging in or out in one tab updates the others (the event fires only there).
window.addEventListener('storage', (e) => {
  if (e.key === SESSION_STORAGE_KEY || e.key === null) {
    current = parseSession(localStorage.getItem(SESSION_STORAGE_KEY))
    emit()
  }
})

export function useSession(): Session | null {
  return useSyncExternalStore(subscribe, getSession)
}

// Only paths inside the app, so ?next= can't send someone to another site.
export function safeNext(next: string | null): string {
  if (next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')) return next
  return '/'
}

export function loginPath(next: string): string {
  return `/login?next=${encodeURIComponent(next)}`
}
