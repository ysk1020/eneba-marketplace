import { Link } from 'react-router'
import { formatCents } from '../../lib/money'
import { PLATFORM_LABELS, REGION_LABELS } from '../../lib/labels'
import type { Order, OrderItem } from '../../types/api'
import { CopyButton } from '../ui/CopyButton'
import styles from './OrderDetails.module.css'

const STATUS_LABELS: Record<Order['status'], string> = {
  paid: 'Paid',
  pending: 'Pending',
  failed: 'Failed',
}

function formatOrderDate(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

// The API returns one item per key. Group them by offer, in first-seen order,
// so 2 copies of a game show as one line with 2 keys.
function groupByOffer(items: OrderItem[]): OrderItem[][] {
  const groups = new Map<number, OrderItem[]>()
  for (const item of items) {
    const group = groups.get(item.offer_id)
    if (group) group.push(item)
    else groups.set(item.offer_id, [item])
  }
  return [...groups.values()]
}

// One order: header (number, date, status, total) and each game with its keys.
export function OrderDetails({ order }: { order: Order }) {
  return (
    <article className={styles.order} aria-labelledby={`order-${order.id}`}>
      <header className={styles.header}>
        <h2 id={`order-${order.id}`} className={styles.number}>
          <Link to={`/orders/${order.id}`}>Order #{order.id}</Link>
        </h2>
        <span className={styles.date}>{formatOrderDate(order.created_at)}</span>
        <span className={`${styles.status} ${styles[order.status]}`}>{STATUS_LABELS[order.status]}</span>
        <span className={styles.total}>{formatCents(order.total_cents)}</span>
      </header>

      <ul className={styles.games}>
        {groupByOffer(order.items).map((group) => {
          const { product, seller_name, price_cents, offer_id } = group[0]
          return (
            <li key={offer_id} className={styles.game}>
              <div className={styles.cover}>
                {product.cover_image_url ? (
                  <img src={product.cover_image_url} alt="" loading="lazy" />
                ) : (
                  <span aria-hidden="true">{product.name.charAt(0)}</span>
                )}
              </div>
              <div className={styles.gameInfo}>
                <Link to={`/product/${product.slug}`} className={styles.gameName}>
                  {product.name}
                </Link>
                <span className={styles.meta}>
                  {PLATFORM_LABELS[product.platform]} · {REGION_LABELS[product.region]} · sold by {seller_name} ·{' '}
                  {group.length} × {formatCents(price_cents)}
                </span>
                <ul className={styles.keys} aria-label={`Keys for ${product.name}`}>
                  {group.map((item) => (
                    <li key={item.id} className={styles.key}>
                      {item.key_code ? (
                        <>
                          <code className={styles.code}>{item.key_code}</code>
                          <CopyButton text={item.key_code} label={`key for ${product.name}`} />
                        </>
                      ) : (
                        <span className={styles.noKey}>Key not available yet</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          )
        })}
      </ul>
    </article>
  )
}
