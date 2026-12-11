import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { router } from './App'
import { setUnauthorizedHandler } from './api/client'
import { clearSession, loginPath } from './auth/session'
import { CartProvider } from './cart/CartProvider'
import './styles/global.css'

// A 401 from any 🔒 request: go to login (and back here afterwards), then drop
// the session. Navigating first means the page that needed the login has
// already left, so its own redirect can't race this one.
setUnauthorizedHandler(() => {
  const { pathname, search } = router.state.location
  const target = pathname === '/login' ? `${pathname}${search}` : `${loginPath(pathname + search)}&expired=1`
  void router.navigate(target, { replace: true }).finally(clearSession)
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CartProvider>
      <RouterProvider router={router} />
    </CartProvider>
  </StrictMode>,
)
