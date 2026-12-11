// Response shapes of the backend, copied from docs/api.md. Keep the two in step.

export type Platform = 'steam' | 'xbox' | 'psn' | 'epic'
export type Region = 'eu' | 'us' | 'global'

export type ProductCard = {
  id: number
  slug: string
  name: string
  platform: Platform
  region: Region
  genre: string
  cover_image_url: string | null
  price_cents: number | null
  compare_at_price_cents: number | null
  discount_percent: number | null
  offer_count: number
}

export type ProductList = {
  items: ProductCard[]
  page: number
  page_size: number
  total: number
  total_pages: number
}

export type Seller = { id: number; name: string; rating: number }

export type Offer = {
  id: number
  seller: Seller
  price_cents: number
  compare_at_price_cents: number | null
  keys_left: number
}

export type ProductDetail = Omit<
  ProductCard,
  'price_cents' | 'compare_at_price_cents' | 'discount_percent' | 'offer_count'
> & { description: string; offers: Offer[] }

export type Banner = { id: number; title: string; image_url: string; product_slug: string | null }

export type HomepageBlock =
  | { id: string; type: 'banner_carousel'; title: string | null; banners: Banner[] }
  | { id: string; type: 'product_row'; title: string | null; products: ProductCard[] }

export type Homepage = { blocks: HomepageBlock[] }

export type User = { id: number; email: string; created_at: string }

export type AuthResponse = { token: string; user: User }

export type OrderStatus = 'pending' | 'paid' | 'failed'

// One item per key: buying 2 copies of an offer gives 2 items.
export type OrderItem = {
  id: number
  offer_id: number
  seller_name: string
  price_cents: number
  key_code: string | null
  product: Pick<ProductCard, 'name' | 'slug' | 'platform' | 'region' | 'cover_image_url'>
}

export type Order = {
  id: number
  status: OrderStatus
  total_cents: number
  created_at: string
  items: OrderItem[]
}

export type OrderList = { orders: Order[] }

export type ApiErrorBody = { error: string }
