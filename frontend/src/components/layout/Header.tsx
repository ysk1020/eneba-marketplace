import { Link, useLocation, useSearchParams } from 'react-router'
import { useCart } from '../../cart/cart'
import { PLATFORM_LABELS, PLATFORMS } from '../../lib/labels'
import styles from './Header.module.css'
import { SearchBar } from './SearchBar'

export function Header() {
  const { count } = useCart()
  const { pathname } = useLocation()
  const [searchParams] = useSearchParams()

  // On the store, the search box shows the current query. Using it as the key
  // resets the box whenever the URL's query changes (e.g. Back, or the × chip).
  const urlQuery = pathname === '/store' ? (searchParams.get('q') ?? '') : ''

  return (
    <header className={styles.header}>
      <div className={styles.top}>
        <Link to="/" className={styles.logo} aria-label="keyshop home">
          <span className={styles.logoAccent}>key</span>shop
        </Link>

        <SearchBar key={urlQuery} initialQuery={urlQuery} />

        <nav className={styles.actions} aria-label="Account">
          <Link to="/cart" className={styles.iconLink}>
            <CartIcon />
            <span className="visually-hidden">Cart, {count} items</span>
            {count > 0 && (
              <span className={styles.badge} aria-hidden="true">
                {count > 99 ? '99+' : count}
              </span>
            )}
          </Link>
          <Link to="/login" className={styles.login}>
            Log in
          </Link>
        </nav>
      </div>

      <nav className={styles.categories} aria-label="Categories">
        <Link to="/store" className={styles.category}>
          All games
        </Link>
        {PLATFORMS.map((p) => (
          <Link key={p} to={`/store?platform=${p}`} className={styles.category}>
            {PLATFORM_LABELS[p]}
          </Link>
        ))}
      </nav>
    </header>
  )
}

function CartIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.76L20 8H6.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9" cy="19.5" r="1.5" fill="currentColor" />
      <circle cx="17" cy="19.5" r="1.5" fill="currentColor" />
    </svg>
  )
}
