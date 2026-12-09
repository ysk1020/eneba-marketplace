// Paths for the product endpoints. Pages pass these to useApi, which does the fetching.

// The query params GET /products accepts (docs/api.md). The Store page copies
// only these from its URL, so unrelated params never reach the backend.
export const PRODUCT_QUERY_KEYS = [
  'platform',
  'region',
  'min_price',
  'max_price',
  'q',
  'sort',
  'page',
  'page_size',
] as const

export function productsPath(params: URLSearchParams): string {
  const query = new URLSearchParams()
  for (const key of PRODUCT_QUERY_KEYS) {
    for (const value of params.getAll(key)) {
      if (value.trim() !== '') query.append(key, value.trim())
    }
  }
  const qs = query.toString()
  return qs ? `/products?${qs}` : '/products'
}

export function productPath(slug: string): string {
  return `/products/${encodeURIComponent(slug)}`
}
