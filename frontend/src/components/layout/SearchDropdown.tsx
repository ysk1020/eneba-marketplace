import { Link } from 'react-router'
import { PLATFORM_LABELS, REGION_LABELS } from '../../lib/labels'
import { formatCents } from '../../lib/money'
import type { ProductList } from '../../types/api'
import styles from './SearchDropdown.module.css'

type Props = {
  id: string
  query: string
  results: ProductList | undefined
  pending: boolean
  failed: boolean
  onPick: () => void
  onSeeAll: () => void
}

export function SearchDropdown({ id, query, results, pending, failed, onPick, onSeeAll }: Props) {
  return (
    // preventDefault on mousedown keeps focus in the input, so clicking a row
    // doesn't blur the form and close the dropdown before the click lands.
    <div id={id} className={styles.panel} onMouseDown={(e) => e.preventDefault()}>
      <Body query={query} results={results} pending={pending} failed={failed} onPick={onPick} />
      <Link
        to={`/store?${new URLSearchParams({ q: query })}`}
        className={styles.seeAll}
        onClick={onSeeAll}
      >
        See all results for “{query}”
      </Link>
    </div>
  )
}

function Body({ query, results, pending, failed, onPick }: Omit<Props, 'id' | 'onSeeAll'>) {
  if (failed) return <p className={styles.message}>Search is unavailable right now.</p>
  if (!results) {
    return (
      <p className={styles.message} role="status">
        Searching…
      </p>
    )
  }
  if (results.items.length === 0) {
    return pending ? (
      <p className={styles.message} role="status">
        Searching…
      </p>
    ) : (
      <p className={styles.message} role="status">
        No games match “{query}”
      </p>
    )
  }

  return (
    <>
      <p className="visually-hidden" role="status">
        {pending ? 'Searching' : `${results.total} results`}
      </p>
      <ul className={`${styles.list} ${pending ? styles.dimmed : ''}`}>
        {results.items.map((p) => (
          <li key={p.id}>
            <Link to={`/product/${p.slug}`} className={styles.row} onClick={onPick}>
              <span className={styles.thumb}>
                {p.cover_image_url ? (
                  <img src={p.cover_image_url} alt="" loading="lazy" />
                ) : (
                  <span aria-hidden="true">{p.name.charAt(0)}</span>
                )}
              </span>
              <span className={styles.text}>
                <span className={styles.name}>{p.name}</span>
                <span className={styles.meta}>
                  {PLATFORM_LABELS[p.platform]} · {REGION_LABELS[p.region]}
                </span>
              </span>
              {p.price_cents === null ? (
                <span className={styles.soldOut}>Sold out</span>
              ) : (
                <span className={styles.price}>{formatCents(p.price_cents)}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
