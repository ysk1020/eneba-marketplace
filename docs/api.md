# API Reference

The backend endpoints the frontend uses. Implementation details and test results are in
[logs/backend-log.md](logs/backend-log.md). Example calls are in
[../backend/requests.http](../backend/requests.http).

**Base URL:**
- Local: `http://localhost:8080`
- Production: the Render URL, which the frontend reads from `VITE_API_URL`

**Rules that apply to every endpoint:**
- **Methods:** all endpoints are `GET` and none need login yet. CORS allows only `FRONTEND_ORIGIN`.
- **Money is in integer cents:** `price_cents: 3204` means €32.04. Format it for display; never do
  float maths on it.
- **Errors** always look like `{"error": "message"}`, with status 400, 404 or 500. A 503 comes only
  from `/health`.
- **Cold starts:** on the free tier, the first request after about 15 idle minutes can take up to a
  minute while Render wakes up.

## `GET /health`

```json
{ "status": "ok", "database": "ok" }                 // 200
{ "status": "error", "database": "unreachable" }     // 503
```

## `GET /products`

The store catalog. The navbar search uses it too.

| Query param | Notes |
|---|---|
| `platform` | repeatable: `steam`, `xbox`, `psn`, `epic` |
| `region` | repeatable: `eu`, `us`, `global` |
| `min_price`, `max_price` | in euros, e.g. `10` or `19.99` |
| `q` | search text, 2–100 characters, tolerates typos and aliases (`cyberpnk`, `gta`) |
| `sort` | `relevance` (default when `q` is set), `newest` (default otherwise), `price_asc`, `price_desc` |
| `page`, `page_size` | `page` defaults to 1; `page_size` defaults to 24, maximum 48 |

```json
{
  "items": [ProductCard],
  "page": 1, "page_size": 24, "total": 40, "total_pages": 2
}
```

How the frontend should use it:
- **Navbar dropdown:** `/products?q=…&page_size=5`. Wait until the user has typed 2 characters,
  and debounce.
- **"See all results":** the Store page with the same `q`.
- **Invalid parameters** return 400.

## `GET /products/{slug}`

The product page.

```json
{
  "id": 1, "slug": "cyberpunk-2077-steam-global", "name": "Cyberpunk 2077",
  "description": "An open-world action RPG…",
  "platform": "steam", "region": "global", "genre": "RPG",
  "cover_image_url": "https://…",
  "offers": [
    { "id": 2, "seller": { "id": 4, "name": "NordicKeys", "rating": 4.2 },
      "price_cents": 3204, "compare_at_price_cents": null, "keys_left": 5 },
    { "id": 1, "seller": { "id": 3, "name": "GameDrop", "rating": 4.5 },
      "price_cents": 2999, "compare_at_price_cents": null, "keys_left": 0 }
  ]
}
```

- **Offer order:** in-stock offers come first, cheapest first. Sold-out offers (`keys_left: 0`)
  come last; show them disabled.
- **`offers` can be `[]`** if a product has no sellers.
- **The cart stores `offer.id`.**
- **Unknown slug:** 404 `{"error":"product not found"}`.

## `GET /homepage`

```json
{ "blocks": [
  { "id": "hero", "type": "banner_carousel", "title": null,
    "banners": [{ "id": 1, "title": "Night City awaits", "image_url": "https://…",
                  "product_slug": "cyberpunk-2077-steam-global" }] },
  { "id": "best_sellers", "type": "product_row", "title": "Best sellers", "products": [ProductCard] },
  { "id": "deals",        "type": "product_row", "title": "Deals",        "products": [ProductCard] }
] }
```

- **Order:** render the blocks in the order received, using `id` as the React key.
- **Picking a component:** choose it by `type`. Skip any type you don't recognise, so a new block
  on the backend can't break the page.
- **Banner links:** `product_slug` can be `null`, meaning the banner doesn't link anywhere.

## Shared `ProductCard`

Used by the store, search and homepage.

```json
{ "id": 32, "slug": "stardew-valley-steam-global", "name": "Stardew Valley",
  "platform": "steam", "region": "global", "genre": "Simulation",
  "cover_image_url": "https://…",
  "price_cents": 724, "compare_at_price_cents": 1118, "discount_percent": 35, "offer_count": 4 }
```

- `price_cents` is the cheapest offer that still has keys; `null` means every seller is sold out
  (sort those last).
- `discount_percent` is `null` when the product isn't on deal.
- `offer_count` is the number of sellers with stock.

## TypeScript types

```ts
type Platform = 'steam' | 'xbox' | 'psn' | 'epic'
type Region = 'eu' | 'us' | 'global'

type ProductCard = {
  id: number; slug: string; name: string; platform: Platform; region: Region; genre: string
  cover_image_url: string | null
  price_cents: number | null; compare_at_price_cents: number | null
  discount_percent: number | null; offer_count: number
}
type ProductList = { items: ProductCard[]; page: number; page_size: number; total: number; total_pages: number }

type Seller = { id: number; name: string; rating: number }
type Offer = { id: number; seller: Seller; price_cents: number; compare_at_price_cents: number | null; keys_left: number }
type ProductDetail = Omit<ProductCard, 'price_cents' | 'compare_at_price_cents' | 'discount_percent' | 'offer_count'>
  & { description: string; offers: Offer[] }

type Banner = { id: number; title: string; image_url: string; product_slug: string | null }
type HomepageBlock =
  | { id: string; type: 'banner_carousel'; title: string | null; banners: Banner[] }
  | { id: string; type: 'product_row'; title: string | null; products: ProductCard[] }
type Homepage = { blocks: HomepageBlock[] }

type ApiError = { error: string }
```

## Not built yet

Auth (signup and login with JWT), checkout and order history. These will be `POST` endpoints
added in the next backend phases.
