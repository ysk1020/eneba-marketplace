import type { ReactNode } from 'react'
import type { ApiError } from '../../api/client'
import { Button } from './Button'
import styles from './ErrorState.module.css'

type Props = {
  error: ApiError
  onRetry?: () => void
  // Extra actions, e.g. "Clear filters" on the store.
  children?: ReactNode
}

export function ErrorState({ error, onRetry, children }: Props) {
  return (
    <div className={styles.wrap} role="alert">
      <p className={styles.title}>Something went wrong</p>
      <p className={styles.message}>{error.message}</p>
      <div className={styles.actions}>
        {onRetry && <Button onClick={onRetry}>Try again</Button>}
        {children}
      </div>
    </div>
  )
}
