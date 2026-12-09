# Data Model

Derived from the user journey: `Homepage/Search → Product page → Cart → Checkout (login) → Payment → Order + key`.
Each table exists because a specific step in that journey needs it — see [plan.md](plan.md) for build order and [logs/decision.md](logs/decision.md) for the scope reasoning behind what's deep vs. simple.

## Tables

### `products`

| column          | type                             | notes |
| --------------- | -------------------------------- | ----- |
| id              | PK                               |       |
| name            | text                             |       |
| description     | text                             | shown on the product page |
| slug            | text, unique                     |       |
| platform        | enum (steam, xbox, psn, epic, …) |       |
| region          | enum (eu, us, global, …)         |       |
| genre           | text                             |       |
| cover_image_url | text                             |       |
| search_aliases  | text, default ''                 | shorthand like `gta gta5 gtav` (migration 0003) |
| created_at      | timestamp                        |       |

**Relationships:** has many `offers`; referenced by `banners.link_product_id`.
**Search:** `name` and `search_aliases` each have a trigram (GIN) index. Trigrams catch typos in the name, but not abbreviations: "gta" shares almost nothing with "Grand Theft Auto V", so common shorthands are stored as aliases and matched the same way.
**Why:** a product is already a specific sellable SKU (platform + region baked in), not a game with separate variant tables — Store/Search is the "simple" scope area, so no joins are added for a small, fixed set of filter values.

### `sellers`

| column     | type      | notes |
| ---------- | --------- | ----- |
| id         | PK        |       |
| name       | text      |       |
| rating     | numeric   |       |
| created_at | timestamp |       |

**Relationships:** has many `offers`.
**Why:** minimal identity, just enough for offers to be attributed and compared. No seller accounts/dashboard — out of scope.

### `offers`

| column           | type              | notes               |
| ---------------- | ----------------- | ------------------- |
| id               | PK                |                     |
| product_id       | FK → products.id  |                     |
| seller_id        | FK → sellers.id   |                     |
| price            | numeric           | current price       |
| compare_at_price | numeric, nullable | set when discounted |
| created_at       | timestamp         |                     |

**Relationships:** belongs to `products`, belongs to `sellers`; has many `product_keys`.
**Why:** one row per seller per product is what makes this a _marketplace_ — the product page compares these. `compare_at_price` drives the homepage "Deals" block directly from real offer data, no separate curated discount table to drift out of sync.

### `product_keys`

| column        | type                          | notes                            |
| ------------- | ----------------------------- | -------------------------------- |
| id            | PK                            |                                  |
| offer_id      | FK → offers.id                |                                  |
| key_code      | text                          | the secret e.g. `XXXX-YYYY-ZZZZ` |
| order_item_id | FK → order_items.id, nullable, unique | null = unsold            |
| created_at    | timestamp                     |                                  |

**Relationships:** belongs to `offers`; optionally claimed by one `order_items` row.
**Why:** every unit of stock is a row, not a counter. Stock available = `count(*) where order_item_id is null`. Claiming a key is one `UPDATE … WHERE order_item_id IS NULL` inside the checkout transaction, so two buyers physically cannot be assigned the same key — this is the core of the "checkout/key fulfillment" deep dive.
**This is the only place the item ↔ key link is stored.** It lives here, not on `order_items`, because claiming happens on the key row and its `NULL` already means "unsold". `UNIQUE` stops one item from holding two keys. Storing the link on both sides would let the two copies disagree, and would make the two tables reference each other in a circle.

### `banners`

| column          | type                       | notes |
| --------------- | -------------------------- | ----- |
| id              | PK                         |       |
| image_url       | text                       |       |
| title           | text                       |       |
| link_product_id | FK → products.id, nullable |       |
| sort_order      | int                        |       |
| active          | boolean                    |       |
| created_at      | timestamp                  |       |

**Relationships:** optionally references `products`.
**Why:** homepage banner content is editorial/curated, not derivable from transactions — it needs to exist as its own data even though "nothing is hardcoded in React."

### `users`

| column        | type         | notes |
| ------------- | ------------ | ----- |
| id            | PK           |       |
| email         | text, unique |       |
| password_hash | text         |       |
| created_at    | timestamp    |       |

**Relationships:** has many `orders`.
**Why:** minimal auth — just enough to gate checkout and order history, per the "simple but real" auth decision.

### `orders`

| column       | type                         | notes |
| ------------ | ---------------------------- | ----- |
| id           | PK                           |       |
| user_id      | FK → users.id                |       |
| status       | enum (pending, paid, failed) |       |
| total_amount | numeric                      |       |
| created_at   | timestamp                    |       |

**Relationships:** belongs to `users`; has many `order_items`.
**Why:** represents one checkout attempt. `status` lets the simulated payment flip pending → paid and key assignment happen atomically in the same transaction.

### `order_items`

| column            | type                                         | notes                 |
| ----------------- | -------------------------------------------- | --------------------- |
| id                | PK                                           |                       |
| order_id          | FK → orders.id                               |                       |
| offer_id          | FK → offers.id                               |                       |
| price_at_purchase | numeric                                      | copied, not read live |
| created_at        | timestamp                                    |                       |

**Relationships:** belongs to `orders`, belongs to `offers`; has one `product_keys` row once claimed (found via `product_keys.order_item_id`).
**Why:** price is copied at purchase time so order history stays accurate even if the seller's live price later changes — this also forces checkout to re-validate against the _current_ offer price rather than trusting a stale client-side cart.
**One row per key bought, no `quantity` column.** Buying 3 copies of an offer creates 3 rows, each with its own key and price. The schema can't force every *paid* item to have a key; the checkout transaction guarantees it by rolling back when no unsold key can be claimed.

## Deliberately not a table

- **Cart** — lives client-side (React state + localStorage) until checkout, where it's sent as offer IDs + quantities and re-validated server-side. No cart/cart_items table: not a deep-dive area, no cross-device sync requirement.
- **Best sellers** — computed, not stored: `count(order_items) join orders where status = paid, group by product, order by count desc`. Keeps the homepage block honestly data-driven instead of a hardcoded top-N list.

## Relationships (ER overview)

```mermaid
%%{init: {, 'er': {'minEntityWidth': 180, 'fontSize': 16}}}%%
erDiagram
    users ||--o{ orders : places
    orders ||--o{ order_items : contains
    products ||--o{ offers : "listed by sellers as"
    sellers ||--o{ offers : makes
    offers ||--o{ product_keys : "stocked with"
    offers ||--o{ order_items : "sold as"
    product_keys ||--o| order_items : "claimed by"
    products ||--o{ banners : "featured in"
```
