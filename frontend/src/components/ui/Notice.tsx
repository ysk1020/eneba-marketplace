import type { ReactNode } from 'react'
import styles from './Notice.module.css'

// An inline message box: an error the user should act on, or plain info.
export function Notice({ tone = 'error', children }: { tone?: 'error' | 'info' | 'success'; children: ReactNode }) {
  return (
    <div className={`${styles.notice} ${styles[tone]}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  )
}
