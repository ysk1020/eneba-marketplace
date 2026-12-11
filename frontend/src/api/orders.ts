import type { CartItem } from '../cart/cart'
import type { Order } from '../types/api'
import { apiPost } from './client'

export const ORDERS_PATH = '/orders'

export function orderPath(id: number | string): string {
  return `/orders/${encodeURIComponent(id)}`
}

// Only offer ids and quantities go to the server; it uses its own prices.
// 201 = new order, 200 = this key already made an order (same order back).
export function placeOrder(items: CartItem[], idempotencyKey: string): Promise<Order> {
  return apiPost<Order>(
    ORDERS_PATH,
    { items: items.map(({ offer_id, quantity }) => ({ offer_id, quantity })) },
    { auth: true, headers: { 'Idempotency-Key': idempotencyKey } },
  )
}
