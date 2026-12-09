import type { ReactNode } from 'react'
import styles from './PagePlaceholder.module.css'

// Stand-in for pages that are routed but not built yet.
export function PagePlaceholder({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className={styles.wrap}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.note}>{children ?? 'Coming soon.'}</p>
    </section>
  )
}
