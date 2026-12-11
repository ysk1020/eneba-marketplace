import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError } from '../api/client'
import { placeOrder } from '../api/orders'
import { useCart } from '../cart/cart'
import { checkoutAttemptKey, endCheckoutAttempt } from '../cart/checkoutAttempt'
import { Button } from '../components/ui/Button'
import { Field } from '../components/ui/Field'
import { Notice } from '../components/ui/Notice'
import { formatCents } from '../lib/money'
import type { CartLocationState } from './CartPage'
import styles from './CheckoutPage.module.css'
import type { OrderLocationState } from './OrderPage'

// The payment is simulated (docs/api.md): this form is checked here for a
// realistic feel and never sent anywhere. Only the cart goes to the server.
type Card = { name: string; number: string; expiry: string; cvc: string }
type CardErrors = Partial<Record<keyof Card, string>>

const TEST_CARD = '4242 4242 4242 4242'

function digits(s: string): string {
  return s.replace(/\D/g, '')
}

// The checksum every real card number passes, so typos are caught.
function luhnValid(number: string): boolean {
  let sum = 0
  for (let i = 0; i < number.length; i++) {
    let d = Number(number[number.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

function validateCard(card: Card, now = new Date()): CardErrors {
  const errors: CardErrors = {}
  if (card.name.trim() === '') errors.name = 'Enter the name on the card.'

  const number = digits(card.number)
  if (number.length < 13 || number.length > 19 || !luhnValid(number)) {
    errors.number = 'Enter a valid card number.'
  }

  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(card.expiry.trim())
  const month = m ? Number(m[1]) : 0
  if (!m || month < 1 || month > 12) {
    errors.expiry = 'Use the format MM/YY.'
  } else {
    // A card is valid until the end of its expiry month.
    const year = 2000 + Number(m[2])
    const endOfMonth = new Date(year, month, 1)
    if (endOfMonth <= now) errors.expiry = 'This card has expired.'
  }

  if (!/^\d{3,4}$/.test(card.cvc.trim())) errors.cvc = 'Enter the 3 or 4 digits on the back.'
  return errors
}

// "4242424242424242" → "4242 4242 4242 4242" while typing.
function formatCardNumber(value: string): string {
  return digits(value)
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, '$1 ')
}

// "1228" → "12/28" while typing.
function formatExpiry(value: string): string {
  const d = digits(value).slice(0, 4)
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function CheckoutPage() {
  const { items, totalCents, clear } = useCart()
  const navigate = useNavigate()
  const [card, setCard] = useState<Card>({ name: '', number: '', expiry: '', cvc: '' })
  const [cardErrors, setCardErrors] = useState<CardErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  // State updates aren't instant, so a fast double click could pass the
  // `submitting` check twice. A ref is set synchronously and blocks the second.
  // (The second request would be harmless anyway: same Idempotency-Key.)
  const inFlight = useRef(false)

  if (items.length === 0) {
    return (
      <div className={styles.empty}>
        <title>Checkout | keyshop</title>
        <h1 className={styles.title}>Nothing to check out</h1>
        <p>Your cart is empty.</p>
        <Link to="/store" className={styles.link}>
          Browse the store
        </Link>
      </div>
    )
  }

  function update(field: keyof Card, value: string) {
    setCard((c) => ({ ...c, [field]: value }))
    // Clear a field's error as soon as it's edited.
    if (cardErrors[field]) setCardErrors((e) => ({ ...e, [field]: undefined }))
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (inFlight.current) return

    const errors = validateCard(card)
    setCardErrors(errors)
    if (Object.keys(errors).length > 0) return

    inFlight.current = true
    setSubmitting(true)
    setError(null)
    // Same cart as a failed try → same key, so a retry can't buy twice.
    const key = checkoutAttemptKey(items)
    try {
      const order = await placeOrder(items, key)
      endCheckoutAttempt()
      // Leave the page first, then empty the cart, so this page never shows
      // "Nothing to check out" in between.
      const state: OrderLocationState = { order, justBought: true }
      await navigate(`/orders/${order.id}`, { replace: true, state })
      clear()
    } catch (err) {
      inFlight.current = false
      setSubmitting(false)
      if (!(err instanceof ApiError)) {
        setError(new ApiError(0, 'Something went wrong. Please try again.'))
        return
      }
      if (err.status === 409) {
        // Nothing was bought. Back to the cart, which reloads stock and marks the line.
        const state: CartLocationState = { checkoutError: capitalize(err.message) }
        void navigate('/cart', { state })
        return
      }
      // 401 is handled by the API client (back to login, cart kept).
      if (err.status !== 401) setError(err)
    }
  }

  return (
    <div className={styles.page}>
      <title>Checkout | keyshop</title>
      <h1 className={styles.title}>Checkout</h1>

      <div className={styles.layout}>
        <form className={styles.form} onSubmit={onSubmit} noValidate aria-describedby="demo-note">
          <h2 className={styles.heading}>Payment</h2>
          <p id="demo-note" className={styles.demo}>
            Demo payment: no real card is charged and the card details never leave this page. Use the
            test card <strong>{TEST_CARD}</strong> with any future date.
          </p>

          {error && (
            <Notice>
              {error.message}
              {error.status === 0 || error.status >= 500 ? ' Press Pay again to retry: you won’t be charged twice.' : ''}
            </Notice>
          )}

          <Field
            label="Name on card"
            autoComplete="cc-name"
            value={card.name}
            error={cardErrors.name}
            onChange={(e) => update('name', e.target.value)}
          />
          <Field
            label="Card number"
            inputMode="numeric"
            autoComplete="cc-number"
            placeholder={TEST_CARD}
            value={card.number}
            error={cardErrors.number}
            onChange={(e) => update('number', formatCardNumber(e.target.value))}
          />
          <div className={styles.row}>
            <Field
              label="Expiry"
              inputMode="numeric"
              autoComplete="cc-exp"
              placeholder="MM/YY"
              value={card.expiry}
              error={cardErrors.expiry}
              onChange={(e) => update('expiry', formatExpiry(e.target.value))}
            />
            <Field
              label="CVC"
              inputMode="numeric"
              autoComplete="cc-csc"
              placeholder="123"
              maxLength={4}
              value={card.cvc}
              error={cardErrors.cvc}
              onChange={(e) => update('cvc', digits(e.target.value))}
            />
          </div>

          <Button type="submit" className={styles.pay} disabled={submitting}>
            {submitting ? 'Processing…' : `Pay ${formatCents(totalCents)}`}
          </Button>
        </form>

        <aside className={styles.summary} aria-label="Order summary">
          <h2 className={styles.heading}>Your order</h2>
          <ul className={styles.items}>
            {items.map((i) => (
              <li key={i.offer_id} className={styles.item}>
                <span className={styles.itemName}>
                  {i.name} <span className={styles.qty}>× {i.quantity}</span>
                </span>
                <span>{formatCents(i.price_cents * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className={styles.totalRow}>
            <span>Total</span>
            <span className={styles.total}>{formatCents(totalCents)}</span>
          </div>
          <p className={styles.fine}>
            You pay the sellers’ prices at the moment of purchase; your receipt shows the final amount.
          </p>
          <Link to="/cart" className={styles.link}>
            Edit cart
          </Link>
        </aside>
      </div>
    </div>
  )
}
