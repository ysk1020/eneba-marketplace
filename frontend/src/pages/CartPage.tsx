import { Link, useLocation, useNavigate } from 'react-router'
import { maxQuantity, MAX_PER_OFFER, useCart, type CartItem } from '../cart/cart'
import { useCartStock, type LiveOffer } from '../cart/useCartStock'
import { Button } from '../components/ui/Button'
import { Notice } from '../components/ui/Notice'
import { formatCents } from '../lib/money'
import styles from './CartPage.module.css'

// Set by checkout after a 409, so the cart can say which game ran out.
export type CartLocationState = { checkoutError?: string } | null

// The state of one line against the live stock.
type LineStatus =
  | { kind: 'unknown' } // stock still loading or failed to load
  | { kind: 'ok'; live: LiveOffer }
  | { kind: 'tooMany'; live: LiveOffer } // more in the cart than the seller has left
  | { kind: 'soldOut' }

function lineStatus(item: CartItem, offers: Map<number, LiveOffer> | undefined, loaded: Set<string>): LineStatus {
  if (!offers || !loaded.has(item.slug)) return { kind: 'unknown' }
  const live = offers.get(item.offer_id)
  if (!live || live.keys_left === 0) return { kind: 'soldOut' }
  if (item.quantity > live.keys_left) return { kind: 'tooMany', live }
  return { kind: 'ok', live }
}

export function CartPage() {
  const { items, totalCents, setQuantity, remove } = useCart()
  const navigate = useNavigate()
  const location = useLocation()
  const checkoutError = (location.state as CartLocationState)?.checkoutError
  // location.key changes on every navigation, so a bounce back from checkout
  // after a 409 loads fresh stock even if the cart itself didn't change.
  const { offers, loaded, error: stockError } = useCartStock(items, location.key)

  if (items.length === 0) {
    return (
      <div className={styles.empty}>
        <title>Your cart | keyshop</title>
        <h1 className={styles.title}>Your cart is empty</h1>
        {checkoutError && <Notice>{checkoutError}</Notice>}
        <p>Find a game in the store and pick a seller to add a key.</p>
        <Link to="/store" className={styles.storeLink}>
          Browse the store
        </Link>
      </div>
    )
  }

  const statuses = new Map(items.map((i) => [i.offer_id, lineStatus(i, offers, loaded)]))
  const blocked = [...statuses.values()].some((s) => s.kind === 'soldOut' || s.kind === 'tooMany')
  const priceChanged = [...statuses.entries()].some(([offerId, s]) => {
    const item = items.find((i) => i.offer_id === offerId)
    return (s.kind === 'ok' || s.kind === 'tooMany') && item !== undefined && s.live.price_cents !== item.price_cents
  })

  return (
    <div className={styles.page}>
      <title>Your cart | keyshop</title>
      <h1 className={styles.title}>Your cart</h1>

      <div className={styles.notices}>
        {/* Hidden once fresh stock shows every line is fine again. */}
        {checkoutError && (blocked || !offers) && (
          <Notice>
            {checkoutError}. Nothing was bought. Lower the quantity or remove that game, then try again.
          </Notice>
        )}
        {stockError && (
          <Notice tone="info">Couldn't check current stock ({stockError.message}). Checkout will still check it.</Notice>
        )}
      </div>

      <div className={styles.layout}>
        <ul className={styles.lines} aria-label="Items in your cart">
          {items.map((item) => (
            <CartLine
              key={item.offer_id}
              item={item}
              status={statuses.get(item.offer_id) ?? { kind: 'unknown' }}
              onQuantity={(q) => setQuantity(item.offer_id, q)}
              onRemove={() => remove(item.offer_id)}
            />
          ))}
        </ul>

        <aside className={styles.summary} aria-label="Order summary">
          <div className={styles.totalRow}>
            <span>Total</span>
            <span className={styles.total}>{formatCents(totalCents)}</span>
          </div>
          <p className={styles.fine}>
            {priceChanged && 'Some prices changed since you added them. '}
            The final price is set when you pay and shown on your receipt.
          </p>
          {blocked && <p className={styles.blockedNote}>Fix the items marked in red to continue.</p>}
          <Button className={styles.checkout} disabled={blocked} onClick={() => navigate('/checkout')}>
            Go to checkout
          </Button>
          <Link to="/store" className={styles.continue}>
            Continue shopping
          </Link>
        </aside>
      </div>
    </div>
  )
}

type LineProps = {
  item: CartItem
  status: LineStatus
  onQuantity: (quantity: number) => void
  onRemove: () => void
}

function CartLine({ item, status, onQuantity, onRemove }: LineProps) {
  const { name, slug, price_cents, quantity } = item
  // Until the stock is known, only the order limit applies; checkout re-checks.
  const max = status.kind === 'ok' || status.kind === 'tooMany' ? maxQuantity(status.live.keys_left) : MAX_PER_OFFER
  const livePrice = status.kind === 'ok' || status.kind === 'tooMany' ? status.live.price_cents : null
  const bad = status.kind === 'soldOut' || status.kind === 'tooMany'

  return (
    <li className={`${styles.line} ${bad ? styles.lineBad : ''}`}>
      <div className={styles.lineInfo}>
        <Link to={`/product/${slug}`} className={styles.name}>
          {name}
        </Link>
        <span className={styles.unitPrice}>
          {formatCents(price_cents)} each
          {livePrice !== null && livePrice !== price_cents && (
            <span className={styles.priceNow}> · now {formatCents(livePrice)}</span>
          )}
        </span>
        {status.kind === 'soldOut' && <span className={styles.problem}>Sold out: remove it to continue.</span>}
        {status.kind === 'tooMany' && (
          <span className={styles.problem}>
            Only {status.live.keys_left} left.{' '}
            <button type="button" className={styles.fix} onClick={() => onQuantity(status.live.keys_left)}>
              Set to {status.live.keys_left}
            </button>
          </span>
        )}
        {status.kind === 'ok' && quantity >= max && (
          <span className={styles.capNote}>
            {max === status.live.keys_left ? 'All keys left are in your cart' : `Max ${MAX_PER_OFFER} per order`}
          </span>
        )}
      </div>

      <div className={styles.qty} role="group" aria-label={`Quantity of ${name}`}>
        <button
          type="button"
          className={styles.qtyButton}
          onClick={() => onQuantity(quantity - 1)}
          disabled={quantity <= 1 || status.kind === 'soldOut'}
          aria-label="One less"
        >
          −
        </button>
        <span className={styles.qtyValue} aria-live="polite">
          {quantity}
        </span>
        <button
          type="button"
          className={styles.qtyButton}
          onClick={() => onQuantity(quantity + 1)}
          disabled={quantity >= max || status.kind === 'soldOut'}
          aria-label="One more"
        >
          +
        </button>
      </div>

      <span className={styles.lineTotal}>{formatCents(price_cents * quantity)}</span>

      <button type="button" className={styles.remove} onClick={onRemove} aria-label={`Remove ${name}`}>
        Remove
      </button>
    </li>
  )
}
