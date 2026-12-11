import { useCallback, useEffect, useState } from 'react'
import { ApiError, apiGet } from '../api/client'

// After this long, a pending request is probably a Render cold start, so the
// page should say so instead of showing a spinner that looks broken.
const SLOW_AFTER_MS = 4_000

type Settled<T> = { key: string; data?: T; error?: ApiError }

export type ApiState<T> = {
  data: T | undefined
  // The last successful data, even from an older path. Lets a page keep showing
  // the previous results (dimmed) while the next page or filter loads.
  staleData: T | undefined
  error: ApiError | undefined
  loading: boolean
  slow: boolean
  reload: () => void
}

// GETs `path` (null = don't fetch) and refetches whenever it changes. The
// previous request is aborted, so a slow old response can't overwrite a newer one.
// `auth` sends the login token (🔒 endpoints such as /orders).
export function useApi<T>(path: string | null, { auth = false }: { auth?: boolean } = {}): ApiState<T> {
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<Settled<T> | null>(null)
  const [lastData, setLastData] = useState<T | undefined>(undefined)
  const [slowKey, setSlowKey] = useState<string | null>(null)

  // One key per request: a new path or a retry gives a new key.
  const key = path === null ? null : `${attempt}:${path}`

  useEffect(() => {
    if (path === null || key === null) return
    const controller = new AbortController()
    const slowTimer = setTimeout(() => setSlowKey(key), SLOW_AFTER_MS)

    apiGet<T>(path, { signal: controller.signal, auth })
      .then((data) => {
        if (controller.signal.aborted) return
        setSettled({ key, data })
        setLastData(data)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        const error = err instanceof ApiError ? err : new ApiError(0, 'Something went wrong.')
        setSettled({ key, error })
      })
      .finally(() => clearTimeout(slowTimer))

    return () => {
      controller.abort()
      clearTimeout(slowTimer)
    }
  }, [path, key, auth])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  // Results from an older key are ignored, so `loading` is derived, not stored.
  const current = settled !== null && settled.key === key ? settled : null
  const loading = key !== null && current === null

  return {
    data: current?.data,
    staleData: lastData,
    error: current?.error,
    loading,
    slow: loading && slowKey === key,
    reload,
  }
}
