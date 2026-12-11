import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { loginPath, useSession } from './session'

// Pages that need a login (/checkout, /orders). Without a session, go to login
// and come back here afterwards. A stored token that has expired is caught by
// the first 🔒 request, whose 401 sends the user to login the same way.
export function RequireAuth({ children }: { children: ReactNode }) {
  const session = useSession()
  const { pathname, search } = useLocation()
  if (!session) return <Navigate to={loginPath(pathname + search)} replace />
  return children
}
