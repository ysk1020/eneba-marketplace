import { useEffect, useState } from 'react'
import { maxQuantity, useCart } from '../../cart/cart'
import { formatCents } from '../../lib/money'
import type { Offer, ProductDetail } from '../../types/api'
import { Button } from '../ui/Button'
import styles from './OffersTable.module.css'

const LOW_STOCK = 3
const ADDED_FEEDBACK_MS = 1_500

// The backend already sends offers in order (in stock, cheapest first; sold out
// last), so this renders them as they come.
export function OffersTable({ product }: { product: ProductDetail }) {
  const { items, add } = useCart()
  const [addedId, setAddedId] = useState<number | null>(null)

  // "Added ✓" goes back to "Add to cart" after a moment.
  useEffect(() => {
    if (addedId === null) return
    const timer = setTimeout(() => setAddedId(null), ADDED_FEEDBACK_MS)
    return () => clearTimeout(timer)
  }, [addedId])

  // Thanks to the order, the cheapest in-stock offer is the first one, if any is in stock.
  const first = product.offers.at(0)
  const bestId = first && first.keys_left > 0 ? first.id : null

  function onAdd(offer: Offer) {
    add({ offer_id: offer.id, name: product.name, price_cents: offer.price_cents, slug: product.slug })
    setAddedId(offer.id)
  }

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">Seller</th>
          <th scope="col">Rating</th>
          <th scope="col">Price</th>
          <th scope="col">Deal</th>
          <th scope="col">Keys left</th>
          <th scope="col">
            <span className="visually-hidden">Add to cart</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {product.offers.map((offer) => (
          <OfferRow
            key={offer.id}
            offer={offer}
            best={offer.id === bestId}
            inCart={items.find((i) => i.offer_id === offer.id)?.quantity ?? 0}
            justAdded={offer.id === addedId}
            onAdd={() => onAdd(offer)}
          />
        ))}
      </tbody>
    </table>
  )
}

type RowProps = {
  offer: Offer
  best: boolean
  inCart: number
  justAdded: boolean
  onAdd: () => void
}

function OfferRow({ offer, best, inCart, justAdded, onAdd }: RowProps) {
  const { seller, price_cents, compare_at_price_cents, keys_left } = offer
  const soldOut = keys_left === 0
  // The cart can't hold more keys than the seller has (or than one order allows).
  const atCap = !soldOut && inCart >= maxQuantity(keys_left)
  const onDeal = compare_at_price_cents !== null && compare_at_price_cents > price_cents
  const discount = onDeal ? Math.round((1 - price_cents / compare_at_price_cents) * 100) : null

  let label = 'Add to cart'
  if (soldOut) label = 'Sold out'
  else if (justAdded) label = 'Added ✓'
  else if (atCap) label = inCart >= keys_left ? 'All keys in cart' : 'Max per order'

  return (
    <tr className={`${styles.row} ${soldOut ? styles.soldOut : ''} ${best ? styles.best : ''}`}>
      {/* Each cell has one wrapper: on phones the cell is a label/value flex row. */}
      <td data-label="Seller">
        <span className={styles.seller}>
          {seller.name}
          {best && <span className={styles.bestTag}>Best price</span>}
        </span>
      </td>
      <td data-label="Rating">
        <span>
          <span className={styles.star} aria-hidden="true">
            ★
          </span>{' '}
          {seller.rating.toFixed(1)}
          <span className="visually-hidden"> out of 5</span>
        </span>
      </td>
      <td data-label="Price">
        <span>
          <span className={styles.price}>{formatCents(price_cents)}</span>
          {onDeal && (
            <s className={styles.was}>
              <span className="visually-hidden">Was </span>
              {formatCents(compare_at_price_cents)}
            </s>
          )}
        </span>
      </td>
      <td data-label="Deal">
        {discount !== null ? <span className={styles.discount}>-{discount}%</span> : <span aria-hidden="true">–</span>}
      </td>
      <td data-label="Keys left">
        {soldOut ? (
          <span className={styles.soldOutLabel}>Sold out</span>
        ) : (
          <span className={keys_left <= LOW_STOCK ? styles.lowStock : undefined}>{keys_left} left</span>
        )}
      </td>
      <td className={styles.action}>
        <Button
          onClick={onAdd}
          disabled={soldOut || atCap}
          variant={best ? 'primary' : 'secondary'}
          className={styles.addButton}
        >
          {label}
        </Button>
        {inCart > 0 && <span className={styles.inCart}>{inCart} in cart</span>}
      </td>
    </tr>
  )
}
