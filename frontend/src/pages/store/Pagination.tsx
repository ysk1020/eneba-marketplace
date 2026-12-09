import { Link } from 'react-router'
import styles from './Pagination.module.css'

type Props = {
  page: number
  totalPages: number
  // Builds the store URL for a page, keeping every other filter.
  hrefFor: (page: number) => string
}

// Real links rather than buttons: each page has its own URL, so it can be
// opened in a new tab, and a new page scrolls back to the top.
export function Pagination({ page, totalPages, hrefFor }: Props) {
  if (totalPages <= 1) return null

  return (
    <nav className={styles.pagination} aria-label="Pages">
      {page > 1 ? (
        <Link to={hrefFor(page - 1)} className={styles.step} rel="prev">
          ‹ Previous
        </Link>
      ) : (
        <span className={`${styles.step} ${styles.disabled}`}>‹ Previous</span>
      )}

      <ol className={styles.pages}>
        {pageWindow(page, totalPages).map((p, i) =>
          p === 'gap' ? (
            <li key={`gap-${i}`} className={styles.gap} aria-hidden="true">
              …
            </li>
          ) : (
            <li key={p}>
              <Link
                to={hrefFor(p)}
                className={`${styles.page} ${p === page ? styles.current : ''}`}
                aria-current={p === page ? 'page' : undefined}
                aria-label={`Page ${p}`}
              >
                {p}
              </Link>
            </li>
          ),
        )}
      </ol>

      {page < totalPages ? (
        <Link to={hrefFor(page + 1)} className={styles.step} rel="next">
          Next ›
        </Link>
      ) : (
        <span className={`${styles.step} ${styles.disabled}`}>Next ›</span>
      )}
    </nav>
  )
}

// First, last, and the pages next to the current one; "…" for the jumps.
// e.g. page 6 of 12 → 1 … 5 6 7 … 12
function pageWindow(current: number, total: number): (number | 'gap')[] {
  const pages = [...new Set([1, current - 1, current, current + 1, total])]
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b)

  const result: (number | 'gap')[] = []
  for (const p of pages) {
    const prev = result.at(-1)
    if (typeof prev === 'number' && p - prev > 1) result.push('gap')
    result.push(p)
  }
  return result
}
