import styles from './LoadingState.module.css'

// A spinner, plus a cold-start explanation once the request has been slow
// (`slow` comes from useApi).
export function LoadingState({ slow }: { slow: boolean }) {
  return (
    <div className={styles.wrap} role="status" aria-live="polite">
      <span className={styles.spinner} aria-hidden="true" />
      {slow ? (
        <p className={styles.slow}>
          <strong>Waking up the server…</strong>
          <br />
          It sleeps when nobody has visited for a while (free hosting). This can take up to a
          minute, and only happens once.
        </p>
      ) : (
        <span className="visually-hidden">Loading</span>
      )}
    </div>
  )
}
