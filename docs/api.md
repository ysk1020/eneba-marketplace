# API Reference

The backend endpoints the frontend uses. Implementation details and test results are in
[logs/backend-log.md](logs/backend-log.md). Example calls are in
[../backend/requests.http](../backend/requests.http).

**Base URL:**
- Local: `http://localhost:8080`
- Production: the Render URL, which the frontend reads from `VITE_API_URL`

**Rules that apply to every endpoint:**
- **CORS** allows only `FRONTEND_ORIGIN`, with the `Authorization`, `Content-Type` and
  `Idempotency-Key` request headers.
- **Login:** endpoints marked 🔒 need `Authorization: Bearer <token>`. Without a valid token they
  answer 401 `{"error":"unauthorized"}`. See [Auth](#auth).
- **Request bodies** are JSON, at most 1 MB. Unknown fields are rejected with 400.
- **Money is in integer cents:** `price_cents: 3204` means €32.04. Format it for display; never do
  float maths on it.
- **Errors** always look like `{"error": "message"}`, with status 400, 401, 404, 409 or 500. A 503
  comes only from `/health`. The message is written to be shown to the user.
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

## Auth

### `POST /auth/register`

```json
// request
{ "email": "ana@example.com", "password": "at-least-8-chars" }
// 201: the account is created and logged in
{ "token": "eyJhbGciOi…", "user": { "id": 7, "email": "ana@example.com", "created_at": "2026-12-11T10:00:00Z" } }
```

- The email is trimmed and lowercased. It must be a plain address (`Ana <ana@x.com>` is rejected).
- The password must be 8+ characters and at most 72 bytes.
- **400**: invalid email or password, with a message saying which.
- **409**: `{"error":"an account with this email already exists"}`.

### `POST /auth/login`

Same request body. **200** gives the same `{token, user}` shape as register.

- **401** `{"error":"invalid email or password"}` for both an unknown email and a wrong password.
  Show the message as is; don't try to say which one was wrong.

### `GET /me` 🔒

**200** `{ "id": 7, "email": "ana@example.com", "created_at": "…" }`. Use it on app load to check
that a stored token still works.

### The token: how the frontend should handle it

- It's a JWT that is valid for **24 hours**. Treat it as an opaque string: don't decode it, and
  don't build logic on what's inside.
- **Store it in `localStorage`** and send it as `Authorization: Bearer <token>` on 🔒 requests.
  - Why not a cookie: the frontend (`vercel.app`) and the API (`onrender.com`) are different
    sites. A cookie between them must be `SameSite=None`, and browsers increasingly block such
    cross-site cookies.
  - The header is sent only when our code adds it, so there is no CSRF risk.
  - The trade-off is XSS: a script injected into the page could read `localStorage`. React escapes
    what it renders, so never use `dangerouslySetInnerHTML` with API data.
- **Any 401 from a 🔒 endpoint** means the token is missing, expired or invalid: delete it and send
  the user to login, then bring them back to where they were (e.g. checkout).
- **Logout** just deletes the token. There's no server-side logout; the token stays valid until it
  expires.

## Orders

### `POST /orders` 🔒 (checkout)

Headers: `Authorization`, `Content-Type: application/json`, and **`Idempotency-Key`** (required,
1–100 characters).

```json
// request: the cart, as offer ids and quantities. Prices are never sent; the server uses its own.
{ "items": [ { "offer_id": 2, "quantity": 1 }, { "offer_id": 57, "quantity": 2 } ] }
```

**201** gives the created `Order` (shape below), already `paid` and with its keys.

- **Idempotency-Key:** create a new random id (`crypto.randomUUID()`) **when the user starts a
  checkout**, and reuse that same value if the request is retried (timeout, network error, double
  click).
  - A repeat with a key that already produced an order answers **200 with the same order** and
    buys nothing.
  - The key belongs to the user: two users can't collide.
  - After a 409 nothing is stored, so the same key can be used to try again.
- **Validation (400):** 1–20 lines, `offer_id` positive, `quantity` 1–10. A repeated `offer_id`
  is merged, and the merged total is also capped at 10. An unknown offer → 400
  `offer N does not exist`.
- **409** `{"error":"not enough keys left for <product name>"}`: one line couldn't be filled.
  **Nothing was bought**, not even the other lines. Show the message, send the user back to the
  cart, and refresh the product so they see the new stock.
- **Price:** the order uses the offer's price at the moment of checkout, which can differ from the
  price stored in the cart. Show the `total_cents` from the response, not the cart's total.

### `GET /orders` 🔒

**200** `{ "orders": [Order] }`: the logged-in user's orders, newest first, each with its items and
keys. There's no pagination yet.

### `GET /orders/{id}` 🔒

**200** gives one `Order`. **404** `{"error":"order not found"}` if it doesn't exist **or belongs to
someone else**: the API never says which.

### `Order`

```json
{ "id": 13, "status": "paid", "total_cents": 3204, "created_at": "2026-12-11T10:05:00Z",
  "items": [
    { "id": 18, "offer_id": 2, "seller_name": "NordicKeys", "price_cents": 3204,
      "key_code": "XXXX-YYYY-ZZZZ",
      "product": { "name": "Cyberpunk 2077", "slug": "cyberpunk-2077-steam-global",
                   "platform": "steam", "region": "global", "cover_image_url": "https://…" } }
  ] }
```

- **One item per key.** Buying 2 copies of an offer gives 2 items, each with its own `key_code`.
  Group them by `offer_id` for display if you like.
- `price_cents` is the price paid, which stays fixed even if the offer's price changes later.
- `status` is always `paid` today (the payment is simulated). `pending` and `failed` are valid
  values for when a real payment provider is added.
- `key_code` is typed `string | null` for safety, but a paid order always has one.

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

type User = { id: number; email: string; created_at: string }
type AuthResponse = { token: string; user: User }
type Credentials = { email: string; password: string }

type CheckoutRequest = { items: { offer_id: number; quantity: number }[] }
type OrderStatus = 'pending' | 'paid' | 'failed'
type OrderItem = {
  id: number; offer_id: number; seller_name: string; price_cents: number
  key_code: string | null
  product: { name: string; slug: string; platform: Platform; region: Region; cover_image_url: string | null }
}
type Order = { id: number; status: OrderStatus; total_cents: number; created_at: string; items: OrderItem[] }
type OrderList = { orders: Order[] }

type ApiError = { error: string }
```
