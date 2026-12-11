import { getSession, setSession } from '../auth/session'
import type { AuthResponse, User } from '../types/api'
import { ApiError, apiGet, apiPost } from './client'

type Credentials = { email: string; password: string }

// Both answer {token, user}, and a successful register is already logged in.
export async function login(credentials: Credentials): Promise<void> {
  const { token, user } = await apiPost<AuthResponse>('/auth/login', credentials)
  setSession({ token, user })
}

export async function register(credentials: Credentials): Promise<void> {
  const { token, user } = await apiPost<AuthResponse>('/auth/register', credentials)
  setSession({ token, user })
}

// On app load: check that a stored token still works. A 401 logs out quietly
// (no redirect: the visitor may only be browsing). Other errors, such as a cold
// start timeout, keep the session; the next 🔒 request checks it again.
export async function verifySession(): Promise<void> {
  const session = getSession()
  if (!session) return
  try {
    const user = await apiGet<User>('/me', { auth: true, quiet401: true })
    const now = getSession()
    if (now?.token === session.token) setSession({ token: now.token, user })
  } catch (err) {
    if (!(err instanceof ApiError)) throw err
  }
}
