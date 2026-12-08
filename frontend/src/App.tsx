import { useEffect, useState } from 'react'

const API_URL = import.meta.env.VITE_API_URL

type HealthResponse = { status: string; database?: string }

type HealthState =
  | { kind: 'loading' }
  | { kind: 'ok'; database: string }
  | { kind: 'error'; message: string }

function App() {
  const [health, setHealth] = useState<HealthState>({ kind: 'loading' })

  useEffect(() => {
    const controller = new AbortController()

    fetch(`${API_URL}/health`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<HealthResponse>
      })
      .then((data) => {
        setHealth(
          data.status === 'ok'
            ? { kind: 'ok', database: data.database ?? 'unknown' }
            : { kind: 'error', message: `unexpected status "${data.status}"` },
        )
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setHealth({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
      })

    return () => controller.abort()
  }, [])

  return (
    <main>
      <h1>Eneba Marketplace</h1>
      <p>API: {API_URL}</p>
      {health.kind === 'loading' && <p>Checking backend…</p>}
      {health.kind === 'ok' && <p>Backend connected · database {health.database}</p>}
      {health.kind === 'error' && <p>Backend unreachable: {health.message}</p>}
    </main>
  )
}

export default App
