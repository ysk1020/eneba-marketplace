import { useEffect, useState } from 'react'
import { ApiError, apiGet } from '../api/client'
import { productPath } from '../api/products'
import type { ProductDetail } from '../types/api'
import type { CartItem } from './cart'

// The live state of one cart line's offer. A missing offer counts as sold out.
export type LiveOffer = { keys_left: number; price_cents: number }

export type CartStock = {
  // offer_id → live offer, for the games in `loaded`. undefined until the first load.
  offers: Map<number, LiveOffer> | undefined
  // Slugs whose product was fetched. A line of one of these games whose offer is
  // missing from `offers` was removed by the seller: treat it as sold out.
  loaded: Set<string>
  error: ApiError | undefined
}

type Settled = { key: string; offers?: Map<number, LiveOffer>; loaded?: Set<string>; error?: ApiError }

// The cart's prices and stock are copies from when each item was added. This
// loads the current ones (one GET /products/{slug} per game in the cart), so the
// cart page can cap quantities at the real keys left and flag sold-out lines.
// It runs again when the set of games changes, or when `refresh` changes.
export function useCartStock(items: CartItem[], refresh = ''): CartStock {
  const slugs = [...new Set(items.map((i) => i.slug))].sort()
  const slugsKey = slugs.join('\n')
  const requestKey = `${refresh}|${slugsKey}`

  const [settled, setSettled] = useState<Settled | null>(null)

  useEffect(() => {
    if (slugsKey === '') return
    const controller = new AbortController()
    const list = slugsKey.split('\n')

    Promise.all(list.map((slug) => apiGet<ProductDetail>(productPath(slug), { signal: controller.signal })))
      .then((products) => {
        const offers = new Map<number, LiveOffer>()
        for (const p of products) {
          for (const o of p.offers) offers.set(o.id, { keys_left: o.keys_left, price_cents: o.price_cents })
        }
        setSettled({ key: requestKey, offers, loaded: new Set(list) })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setSettled({ key: requestKey, error: err instanceof ApiError ? err : new ApiError(0, 'Something went wrong.') })
      })

    return () => controller.abort()
  }, [slugsKey, requestKey])

  // A result for an older set of games still has the offers of the games that
  // remain, so keep using it while the new one loads (no flicker on remove).
  return {
    offers: settled?.offers,
    loaded: settled?.loaded ?? new Set(),
    error: settled?.key === requestKey ? settled.error : undefined,
  }
}
