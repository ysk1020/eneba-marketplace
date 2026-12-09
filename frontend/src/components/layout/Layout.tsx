import { useEffect } from 'react'
import { Outlet, ScrollRestoration } from 'react-router'
import { warmUpServer } from '../../api/client'
import { Footer } from './Footer'
import { Header } from './Header'
import styles from './Layout.module.css'

export function Layout() {
  // Start waking the backend as soon as the app opens (see warmUpServer).
  useEffect(() => {
    warmUpServer()
  }, [])

  return (
    <div className={styles.shell}>
      <Header />
      <main className={styles.main}>
        <Outlet />
      </main>
      <Footer />
      {/* Scrolls to the top on new pages, restores the position on Back. */}
      <ScrollRestoration />
    </div>
  )
}
