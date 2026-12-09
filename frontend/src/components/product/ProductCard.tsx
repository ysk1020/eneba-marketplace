import { Link } from 'react-router'
import { PLATFORM_LABELS, REGION_LABELS } from '../../lib/labels'
import { formatCents } from '../../lib/money'
import type { ProductCard as ProductCardData } from '../../types/api'
import styles from './ProductCard.module.css'

// The one product tile used by the homepage rows and the store grid.
export function ProductCard({ product }: { product: ProductCardData }) {
  const { slug, name, platform, region, cover_image_url, price_cents, offer_count } = product
  const soldOut = price_cents === null

  return (
    <Link to={`/product/${slug}`} className={`${styles.card} ${soldOut ? styles.soldOut : ''}`}>
      <div className={styles.cover}>
        {cover_image_url ? (
          <img src={cover_image_url} alt="" loading="lazy" />
        ) : (
          <span className={styles.coverFallback} aria-hidden="true">
            {name.charAt(0)}
          </span>
        )}
        <span className={styles.platform}>{PLATFORM_LABELS[platform]}</span>
      </div>

      <div className={styles.body}>
        <h3 className={styles.name}>{name}</h3>
        <p className={styles.region}>{REGION_LABELS[region]}</p>

        <div className={styles.priceBlock}>
          {soldOut ? (
            <p className={styles.soldOutLabel}>Sold out</p>
          ) : (
            <>
              <PriceWas product={product} />
              <p className={styles.from}>From</p>
              <p className={styles.price}>{formatCents(price_cents)}</p>
            </>
          )}
        </div>

        <p className={styles.offers}>
          {offer_count === 0 ? 'No offers in stock' : `${offer_count} ${offer_count === 1 ? 'offer' : 'offers'}`}
        </p>
      </div>
    </Link>
  )
}

// Struck-through old price and the discount, shown only when on deal.
function PriceWas({ product }: { product: ProductCardData }) {
  const { compare_at_price_cents, discount_percent } = product
  if (compare_at_price_cents === null || discount_percent === null) return null
  return (
    <p className={styles.was}>
      <s>
        <span className="visually-hidden">Was </span>
        {formatCents(compare_at_price_cents)}
      </s>
      <span className={styles.discount}>-{discount_percent}%</span>
    </p>
  )
}
