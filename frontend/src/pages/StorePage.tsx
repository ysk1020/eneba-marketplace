import { Link, useSearchParams } from 'react-router'
import { productsPath } from '../api/products'
import { ProductCard } from '../components/product/ProductCard'
import { Button } from '../components/ui/Button'
import { ErrorState } from '../components/ui/ErrorState'
import { LoadingState } from '../components/ui/LoadingState'
import { useApi } from '../hooks/useApi'
import type { ProductList } from '../types/api'
import styles from './StorePage.module.css'
import { FilterPanel } from './store/FilterPanel'
import { Pagination } from './store/Pagination'
import { hasActiveFilters, readStoreState, SORT_LABELS, type SortOption } from './store/storeParams'

// All store state (search, filters, sort, page) lives in the URL query, not in
// useState: refresh and shared links keep it, Back undoes the last change, and
// the URL maps straight onto the GET /products request.
export function StorePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const state = readStoreState(searchParams)
  const { data, staleData, error, loading, slow, reload } = useApi<ProductList>(productsPath(searchParams))

  // Changes the URL. Any filter or sort change goes back to page 1, because the
  // old page number may not exist in the new results. The scroll position is
  // kept, so ticking a checkbox doesn't jump the page.
  //
  // Starts from the live URL, not from `searchParams`: React Router's
  // setSearchParams(prev => …) hands over the params of the last render, so two
  // quick changes (tick Xbox, then press Enter on a price) could lose the first.
  function update(mutate: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(window.location.search)
    mutate(next)
    next.delete('page')
    setSearchParams(next, { preventScrollReset: true })
  }

  function toggle(key: 'platform' | 'region', value: string) {
    update((p) => {
      const current = p.getAll(key)
      p.delete(key)
      const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value]
      for (const v of next) p.append(key, v)
    })
  }

  function setPrice(min: string, max: string) {
    update((p) => {
      if (min) p.set('min_price', min)
      else p.delete('min_price')
      if (max) p.set('max_price', max)
      else p.delete('max_price')
    })
  }

  function setSort(sort: SortOption) {
    update((p) => p.set('sort', sort))
  }

  // Keeps the search text; removes everything else.
  function clearFilters() {
    setSearchParams(state.q ? { q: state.q } : {}, { preventScrollReset: true })
  }

  function clearSearch() {
    update((p) => {
      p.delete('q')
      if (p.get('sort') === 'relevance') p.delete('sort') // relevance needs a search
    })
  }

  function hrefForPage(page: number) {
    const p = new URLSearchParams(searchParams)
    if (page === 1) p.delete('page')
    else p.set('page', String(page))
    const qs = p.toString()
    return qs ? `/store?${qs}` : '/store'
  }

  // While the next page or filter loads, keep showing the previous results
  // (dimmed) instead of flashing an empty page.
  const list = data ?? (loading ? staleData : undefined)
  const filtersActive = hasActiveFilters(state)

  return (
    <div className={styles.page}>
      <div className={styles.titleRow}>
        <h1 className={styles.title}>{state.q ? `Results for “${state.q}”` : 'Store'}</h1>
        {state.q && (
          <button type="button" className={styles.clearSearch} onClick={clearSearch}>
            Clear search ×
          </button>
        )}
      </div>

      <div className={styles.layout}>
        <FilterPanel
          platforms={state.platforms}
          regions={state.regions}
          minPrice={state.minPrice}
          maxPrice={state.maxPrice}
          showClear={filtersActive}
          onToggle={toggle}
          onPrice={setPrice}
          onClear={clearFilters}
        />

        <section className={styles.results} aria-label="Products" aria-busy={loading}>
          <div className={styles.toolbar}>
            <p className={styles.count}>
              {list ? (
                <>
                  Results found: <strong>{list.total}</strong>
                </>
              ) : (
                ' '
              )}
            </p>
            <label className={styles.sort}>
              Sort by
              <select
                value={state.sort}
                onChange={(e) => setSort(e.target.value as SortOption)}
                className={styles.select}
              >
                {(Object.keys(SORT_LABELS) as SortOption[])
                  .filter((s) => s !== 'relevance' || state.q)
                  .map((s) => (
                    <option key={s} value={s}>
                      {SORT_LABELS[s]}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {error ? (
            // e.g. a hand-edited URL the API rejects with 400: offer a way out.
            <ErrorState error={error} onRetry={error.status === 400 ? undefined : reload}>
              <Button variant="secondary" onClick={() => setSearchParams({})}>
                Clear search and filters
              </Button>
            </ErrorState>
          ) : !list ? (
            <LoadingState slow={slow} />
          ) : (
            <>
              {slow && <LoadingState slow />}
              <Results
                list={list}
                dimmed={loading}
                filtersActive={filtersActive || state.q !== ''}
                onClear={() => setSearchParams({})}
                firstPageHref={hrefForPage(1)}
              />
              <Pagination page={list.page} totalPages={list.total_pages} hrefFor={hrefForPage} />
            </>
          )}
        </section>
      </div>
    </div>
  )
}

type ResultsProps = {
  list: ProductList
  dimmed: boolean
  filtersActive: boolean
  onClear: () => void
  firstPageHref: string
}

function Results({ list, dimmed, filtersActive, onClear, firstPageHref }: ResultsProps) {
  if (list.items.length === 0) {
    // Results exist, but the URL asks for a page past the end.
    if (list.total > 0) {
      return (
        <div className={styles.empty}>
          <p>This page is past the last page of results.</p>
          <Link to={firstPageHref} className={styles.emptyLink}>
            Go to page 1
          </Link>
        </div>
      )
    }
    return (
      <div className={styles.empty}>
        <p className={styles.emptyTitle}>No products match</p>
        {filtersActive && (
          <>
            <p>Try fewer filters or a different search.</p>
            <Button variant="secondary" onClick={onClear}>
              Clear search and filters
            </Button>
          </>
        )}
      </div>
    )
  }

  return (
    <ul className={`${styles.grid} ${dimmed ? styles.dimmed : ''}`}>
      {list.items.map((p) => (
        <li key={p.id}>
          <ProductCard product={p} />
        </li>
      ))}
    </ul>
  )
}
