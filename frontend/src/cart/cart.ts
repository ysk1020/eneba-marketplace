import { createContext, useContext } from 'react'

// What the cart remembers about each line. Name, price and slug are copies made
// when the item was added, so the cart page can render without refetching. They
// can go stale; the backend re-checks the real price and stock at checkout.
export type CartItem = {
  offer_id: number
  quantity: number
  name: string
  price_cents: number
  slug: string
}

export type CartContextValue = {
  items: CartItem[]
  count: number // total quantity, shown on the header badge
  totalCents: number
  add: (item: Omit<CartItem, 'quantity'>, quantity?: number) => void
  setQuantity: (offerId: number, quantity: number) => void
  remove: (offerId: number) => void
  clear: () => void
}

export const CartContext = createContext<CartContextValue | null>(null)

export function useCart(): CartContextValue {
  const cart = useContext(CartContext)
  if (cart === null) throw new Error('useCart must be used inside <CartProvider>')
  return cart
}

export const CART_STORAGE_KEY = 'keyshop.cart'

// The backend accepts at most 10 keys of one offer per order (docs/api.md).
export const MAX_PER_OFFER = 10

// How many of an offer the cart may hold: the seller's stock, capped at 10.
export function maxQuantity(keysLeft: number): number {
  return Math.min(keysLeft, MAX_PER_OFFER)
}

// localStorage can hold anything (an old format, a hand edit), so keep only
// entries that have the right shape instead of trusting it.
export function parseStoredCart(raw: string | null): CartItem[] {
  if (raw === null) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (x): x is CartItem =>
        typeof x === 'object' &&
        x !== null &&
        Number.isInteger(x.offer_id) &&
        Number.isInteger(x.quantity) &&
        x.quantity > 0 &&
        typeof x.name === 'string' &&
        Number.isInteger(x.price_cents) &&
        typeof x.slug === 'string',
    )
  } catch {
    return []
  }
}
