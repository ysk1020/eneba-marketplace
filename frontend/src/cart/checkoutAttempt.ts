// The Idempotency-Key for one checkout attempt (docs/api.md, POST /orders).
//
// One attempt = one exact cart. Retrying the same cart (timeout, network error,
// double click, even a page refresh mid-request) reuses the key, so the server
// answers with the order it already made instead of buying twice. Changing the
// cart starts a new attempt with a new key. The key is kept in sessionStorage:
// it survives a refresh but not a new tab, and it's dropped after success.

import type { CartItem } from './cart'

const ATTEMPT_STORAGE_KEY = 'keyshop.checkoutAttempt'

type Attempt = { key: string; cart: string }

// The cart as the server will see it: offer ids and quantities, in a fixed order.
function cartSignature(items: CartItem[]): string {
  return items
    .map((i) => `${i.offer_id}x${i.quantity}`)
    .sort()
    .join(',')
}

export function checkoutAttemptKey(items: CartItem[]): string {
  const cart = cartSignature(items)
  try {
    const stored = JSON.parse(sessionStorage.getItem(ATTEMPT_STORAGE_KEY) ?? 'null') as Attempt | null
    if (stored && stored.cart === cart && typeof stored.key === 'string') return stored.key
  } catch {
    // Unreadable: start a new attempt.
  }
  const attempt: Attempt = { key: crypto.randomUUID(), cart }
  sessionStorage.setItem(ATTEMPT_STORAGE_KEY, JSON.stringify(attempt))
  return attempt.key
}

export function endCheckoutAttempt(): void {
  sessionStorage.removeItem(ATTEMPT_STORAGE_KEY)
}
