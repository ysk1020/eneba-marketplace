// One place that talks to the backend. Every failure becomes an ApiError, so
// pages only check error.status and show error.message.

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

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout

  let res: Response
  try {
    res = await fetch(BASE_URL + path, { signal: combined, headers: { Accept: 'application/json' } })
  } catch (err) {
    // The caller cancelled (page left, inputs changed): not an error to show.
    if (signal?.aborted) throw err
    if (timeout.aborted) {
      throw new ApiError(0, 'The server took too long to respond. Please try again.')
    }
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.")
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body: unknown = await res.json()
      if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
        message = body.error
      }
    } catch {
      // Body wasn't JSON (e.g. a proxy error page): keep the generic message.
    }
    throw new ApiError(res.status, message)
  }

  return (await res.json()) as T
}

// Fire-and-forget request made on app load, so a sleeping Render instance starts
// waking while the user is still looking at the page shell.
export function warmUpServer(): void {
  fetch(`${BASE_URL}/health`).catch(() => {
    // Ignored: real requests report their own errors.
  })
}
