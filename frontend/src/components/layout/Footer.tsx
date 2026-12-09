import { Link } from 'react-router'
import { PLATFORM_LABELS, PLATFORMS } from '../../lib/labels'
import styles from './Footer.module.css'

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <Link to="/" className={styles.logo}>
            <span className={styles.logoAccent}>key</span>shop
          </Link>
          <p className={styles.about}>
            A demo game-key marketplace: compare offers from several sellers and get your key
            instantly. Payments are simulated.
          </p>
        </div>

        <nav aria-label="Shop">
          <h2 className={styles.heading}>Shop</h2>
          <ul className={styles.links}>
            <li>
              <Link to="/store">All games</Link>
            </li>
            {PLATFORMS.map((p) => (
              <li key={p}>
                <Link to={`/store?platform=${p}`}>{PLATFORM_LABELS[p]}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Account">
          <h2 className={styles.heading}>Account</h2>
          <ul className={styles.links}>
            <li>
              <Link to="/login">Log in</Link>
            </li>
            <li>
              <Link to="/register">Register</Link>
            </li>
            <li>
              <Link to="/orders">My orders</Link>
            </li>
            <li>
              <Link to="/cart">Cart</Link>
            </li>
          </ul>
        </nav>
      </div>

      <p className={styles.copyright}>© {new Date().getFullYear()} keyshop · built for the Eneba internship assignment</p>
    </footer>
  )
}
