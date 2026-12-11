// One place that talks to the backend. Every failure becomes an ApiError, so
// pages only check error.status and show error.message.

import { clearSession, getSession } from '../auth/session'

const BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8080').replace(/\/+$/, '')

// Render's free tier can take up to a minute to wake up, so the timeout is
// longer than that worst case.
const REQUEST_TIMEOUT_MS = 90_000

export class ApiError extends Error {
  // 0 means no HTTP response at all: network failure or timeout.
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export type RequestOptions = {
  signal?: AbortSignal
  // Send the stored token (🔒 endpoints only). Public GETs leave it out, so the
  // browser doesn't need a CORS preflight for them.
  auth?: boolean
  // Extra headers, e.g. Idempotency-Key.
  headers?: Record<string, string>
  // On a 401, still log out but don't redirect (the /me check on app load).
  quiet401?: boolean
}

// What to do when a 🔒 request gets a 401: main.tsx sets it to "go to login,
// then clear the session". A setter, not an import, so this file doesn't depend
// on the router. The handler must clear the session itself.
let onUnauthorized: () => void = clearSession
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler
}

async function request<T>(method: 'GET' | 'POST', path: string, body: unknown, opts: RequestOptions): Promise<T> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const combined = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout

  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const token = opts.auth ? getSession()?.token : undefined
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(BASE_URL + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: combined,
    })
  } catch (err) {
    // The caller cancelled (page left, inputs changed): not an error to show.
    if (opts.signal?.aborted) throw err
    if (timeout.aborted) {
      throw new ApiError(0, 'The server took too long to respond. Please try again.')
    }
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.")
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const data: unknown = await res.json()
      if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
        message = data.error
      }
    } catch {
      // Body wasn't JSON (e.g. a proxy error page): keep the generic message.
    }

    // The token is missing, expired or invalid (docs/api.md): log out. Only when
    // we sent one, so a wrong password on /auth/login stays a form error.
    if (res.status === 401 && opts.auth) {
      if (opts.quiet401) clearSession()
      else onUnauthorized()
      message = 'Your session has expired. Please log in again.'
    }
    throw new ApiError(res.status, message)
  }

  return (await res.json()) as T
}

export function apiGet<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  return request<T>('GET', path, undefined, opts)
}

export function apiPost<T>(path: string, body: unknown, opts: RequestOptions = {}): Promise<T> {
  return request<T>('POST', path, body, opts)
}

// Fire-and-forget request made on app load, so a sleeping Render instance starts
// waking while the user is still looking at the page shell.
export function warmUpServer(): void {
  fetch(`${BASE_URL}/health`).catch(() => {
    // Ignored: real requests report their own errors.
  })
}
