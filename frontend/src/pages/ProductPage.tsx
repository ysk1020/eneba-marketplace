import { Link, useParams } from 'react-router'
import { productPath } from '../api/products'
import { OffersTable } from '../components/product/OffersTable'
import { ErrorState } from '../components/ui/ErrorState'
import { LoadingState } from '../components/ui/LoadingState'
import { useApi } from '../hooks/useApi'
import { PLATFORM_LABELS, REGION_LABELS } from '../lib/labels'
import type { ProductDetail } from '../types/api'
import styles from './ProductPage.module.css'

export function ProductPage() {
  const { slug = '' } = useParams()
  const { data: product, error, slow, reload } = useApi<ProductDetail>(productPath(slug))

  if (error?.status === 404) {
    return (
      <div className={styles.notFound}>
        <title>Game not found | keyshop</title>
        <h1 className={styles.notFoundTitle}>Game not found</h1>
        <p>We couldn’t find this game. It may have been removed, or the link is wrong.</p>
        <Link to="/store" className={styles.notFoundLink}>
          Browse the store
        </Link>
      </div>
    )
  }
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!product) return <LoadingState slow={slow} />

  const { name, platform, region, genre, description, cover_image_url, offers } = product

  return (
    <article className={styles.page}>
      <title>{`${name} | keyshop`}</title>

      <div className={styles.hero}>
        <div className={styles.cover}>
          {cover_image_url ? (
            <img src={cover_image_url} alt={`${name} cover`} />
          ) : (
            <span className={styles.coverFallback} aria-hidden="true">
              {name.charAt(0)}
            </span>
          )}
        </div>

        <div className={styles.info}>
          <h1 className={styles.name}>{name}</h1>
          <ul className={styles.chips} aria-label="Product details">
            <li className={styles.chip}>{PLATFORM_LABELS[platform]}</li>
            <li className={`${styles.chip} ${styles.region}`}>{REGION_LABELS[region]}</li>
            <li className={styles.chip}>{genre}</li>
          </ul>
          <p className={styles.description}>{description}</p>
        </div>
      </div>

      <section className={styles.offers} aria-labelledby="offers-title">
        <h2 id="offers-title" className={styles.offersTitle}>
          Offers <span className={styles.offersCount}>({offers.length})</span>
        </h2>
        {offers.length === 0 ? (
          <p className={styles.noOffers}>No sellers have this game right now.</p>
        ) : (
          <OffersTable product={product} />
        )}
      </section>
    </article>
  )
}
