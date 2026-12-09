import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { CART_STORAGE_KEY, CartContext, parseStoredCart, type CartItem } from './cart'

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() =>
    parseStoredCart(localStorage.getItem(CART_STORAGE_KEY)),
  )

  // Save on every change so the cart survives a refresh.
  useEffect(() => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items))
  }, [items])

  // Keep several open tabs in step: the storage event fires in the other tabs.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === CART_STORAGE_KEY) setItems(parseStoredCart(e.newValue))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const add = useCallback((item: Omit<CartItem, 'quantity'>, quantity = 1) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.offer_id === item.offer_id)
      if (existing) {
        return prev.map((i) =>
          i.offer_id === item.offer_id ? { ...i, quantity: i.quantity + quantity } : i,
        )
      }
      return [...prev, { ...item, quantity }]
    })
  }, [])

  const setQuantity = useCallback((offerId: number, quantity: number) => {
    setItems((prev) =>
      quantity <= 0
        ? prev.filter((i) => i.offer_id !== offerId)
        : prev.map((i) => (i.offer_id === offerId ? { ...i, quantity } : i)),
    )
  }, [])

  const remove = useCallback((offerId: number) => {
    setItems((prev) => prev.filter((i) => i.offer_id !== offerId))
  }, [])

  const clear = useCallback(() => setItems([]), [])

  const value = useMemo(
    () => ({
      items,
      count: items.reduce((sum, i) => sum + i.quantity, 0),
      totalCents: items.reduce((sum, i) => sum + i.price_cents * i.quantity, 0),
      add,
      setQuantity,
      remove,
      clear,
    }),
    [items, add, setQuantity, remove, clear],
  )

  return <CartContext value={value}>{children}</CartContext>
}
