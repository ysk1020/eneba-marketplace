# keyshop: a game-key marketplace

A small marketplace for game keys, built for the Eneba internship assignment. Several sellers
offer the same game at different prices. A buyer compares the offers, pays with a demo card, and
receives the key straight away.

**Live:** https://eneba-marketplace-hw.vercel.app

> The first load can take **up to a minute**. The API (Render) and the database (Neon) are on
> free tiers and go to sleep when idle. The site shows a "waking up the server" note while that
> happens. After that, requests are fast.

## Try it

1. **Register** with any email (it isn't verified) and a password of 8+ characters.
2. **Search** in the top bar: `cyberpnk` (a typo), `cyber` (part of a name), `gta` or `rdr2`
   (abbreviations), `witchr`.
3. Open a game and **pick a seller**. The offers are sorted cheapest first, and the cheapest one
   in stock is tagged "Best price".
4. In the **cart**, change quantities. Each line is capped at the seller's keys left (and at 10).
5. **Check out** with the test card `4242 4242 4242 4242`, any future date and any CVC. No real
   payment happens. The keys appear on the next page with copy buttons, and stay under **Orders**.

Also worth a look:
- **Cyberpunk 2077 (Steam)** has a seller with no keys left, on purpose. That row is disabled,
  "Best price" moves to the next seller, and the store card shows the cheapest price that is
  still in stock.
- Open `/checkout` or `/orders` while logged out. You're sent to login, then brought back.

## Stack and why

| Part | Choice | Why |
|---|---|---|
| Frontend | React + TypeScript + Vite, CSS Modules | I already knew React, so my learning time went to the backend. TypeScript catches mistakes in API shapes. |
| Backend | Go, standard library `net/http`, REST | Go was new to me. It's small and explicit, with no framework magic, so I can explain every line. Only 3 libraries: `pgx` (Postgres), `bcrypt`, `golang-jwt`. Plain SQL, no ORM. |
| Database | PostgreSQL (Neon) | The data is relational. Transactions make key assignment safe, and `pg_trgm` gives typo-tolerant search inside the database, with no separate search service. |
| Hosting | Vercel (frontend), Render (API), Neon (DB) | Free tiers, deployed from one monorepo. |

The reasoning in full: [docs/logs/decision.md](docs/logs/decision.md).

## Architecture

```
React (Vercel) ──fetch, JSON──▶ Go API (Render) ──pgx pool──▶ Postgres (Neon)

A request inside the API:
http.Server → withCORS → withLogging → ServeMux → requireAuth (🔒 routes only) → handler → writeJSON
```

- **Backend: one flat `package main`** in `backend/`, one file per area: `main.go` (config,
  server), `routes.go`, `middleware.go`, `respond.go`, `products.go` (store, product page,
  search), `homepage.go`, `auth.go`, `orders.go`, plus `migrations/*.sql`, `seed/seed.sql` and
  `scripts/refill_keys.sql`. Handlers are methods on an `app` struct that holds the DB pool.
- **Frontend** (`frontend/src`):
  - `api/`: a single client (`ApiError`, timeouts, token, global 401 handling) and path helpers
  - `auth/`: the session store (localStorage) and `RequireAuth`
  - `cart/`: the cart context, live stock checks, and the checkout attempt key
  - `pages/`: one file per route
  - `components/`: layout, ui, product, home, order
  - `hooks/useApi`: fetches with cancellation and a cold-start notice
  - `styles/tokens.css`: Eneba's colours, font and radii
- **The homepage is backend-driven.** `GET /homepage` returns typed blocks (banner carousel,
  product rows). React looks up a component for each block type and skips types it doesn't know.
  Nothing about which games to show is in React.

Schema: [docs/data-model.md](docs/data-model.md). Endpoints: [docs/api.md](docs/api.md).

## Scope

The assignment favours a few features done in depth over many done minimally. I put depth
where a shortcut would hurt a buyer's trust most.

| | What | Why |
|---|---|---|
| **Deep** | Search | It's the only feature with a concrete quality bar ("cyberpnk" must find Cyberpunk), and one engine serves both the navbar and the store. |
| **Deep** | Checkout → key | The moment of trust in a marketplace. A double-sold key or a double charge is the worst bug to be caught with. |
| **Deep** | Product page offers | Multiple sellers per game is what makes this a marketplace and not a shop. |
| Simple but real | Homepage blocks, auth, store filters and pagination, Eneba styling | They work end to end, without extras. Auth has no email verification, password reset or OAuth. |
| Skipped | Real payments, seller/admin dashboards, reviews, wishlists, i18n | Not asked for, and they wouldn't add signal. |

## Deep dives, with proof

### Search (pg_trgm)

- The query matches **`ILIKE`** (exact substring) **or `word_similarity` ≥ 0.6** (`q <% name`),
  on the name or on `search_aliases`. Both are backed by GIN trigram indexes.
- `word_similarity` compares the query with the best-matching *part* of the name. Plain
  `similarity` compares whole strings, so long names drag the score down: `witchr` vs "The
  Witcher 3: Wild Hunt" scores 0.21 with `similarity` and 0.71 with `word_similarity`.
- **The threshold was measured, not guessed** (on Neon):
  - every real typo tested scored 0.62–0.72
  - noise scored at most 0.43 (`of war` vs "Call of Duty: Modern Warfare III")
  - nonsense scored at most 0.14
  - 0.5 gave the same results as 0.6, and 0.4 added noise
- Trigrams can't match abbreviations (`gta` vs "Grand Theft Auto V" scores 0.25), so 15 games
  have seeded aliases.
- Results are ranked by relevance, then by similarity to the whole name (so "God of War"
  comes before "God of War Ragnarok"), then by price.
- The navbar is debounced (300 ms, minimum 2 characters) and aborts outdated requests.

| Query | Result |
|---|---|
| `cyberpnk`, `cyber`, `punk` | the 3 Cyberpunk 2077 versions |
| `witcher`, `witchr` | The Witcher 3 (Steam, Xbox) |
| `elden rng`, `hogwarts lgacy` | Elden Ring, Hogwarts Legacy |
| `gta`, `rdr2`, `cod`, `tlou`, `bg3`, `fifa` | the matching game (aliases) |
| `of war` | God of War, then God of War Ragnarok |
| `asdfgh` | nothing |
| `%%`, `_%` | nothing (wildcards are escaped) |

### Checkout → key

A purchase is **one database transaction**:
1. Insert the order as `pending`, with `ON CONFLICT (user_id, idempotency_key) DO NOTHING`.
2. For each offer, in a fixed order (offer id), claim unsold keys:
   `SELECT … FOR UPDATE SKIP LOCKED LIMIT n`.
3. Insert one order item per key, at the offer's current price.
4. Mark the order `paid`, then commit.

If any line is short of keys, the response is a 409 and the rollback undoes everything, so
nothing is bought.

- **Why `SKIP LOCKED`:** with plain `FOR UPDATE`, two buyers both wait for key #1. The second can
  even get a false "sold out" while key #2 is free. With `SKIP LOCKED`, the second buyer takes the
  next free key straight away. Neither can double-sell, because the claimed key's row is locked
  until commit.
- **Idempotency:** the frontend creates a `crypto.randomUUID()` per checkout attempt (per exact
  cart) and sends it as `Idempotency-Key`. A retry after a timeout, a double click or a refresh
  reuses it, and the server returns the order it already made (200) instead of charging again.
  The key is unique per user, so two users can't collide.
- **Prices:** the client sends only `offer_id` + `quantity`. The server uses its own prices,
  in integer cents.

**DB tests**: they run on a Neon test branch over real HTTP with real JWTs. Concurrent requests
are released together through a shared channel. `go test -count=20`, **all 3 passed 20/20**:

| Test | Scenario | Asserts |
|---|---|---|
| `TestCheckoutLastKeyConcurrent` | 1 key, 2 users buy at once | exactly one 201 and one 409; the key belongs to the winner; the loser's pending order was rolled back |
| `TestCheckoutIdempotencyKeyConcurrent` | 1 user sends the same key twice at once | one 201 + one 200 with the same order id; 1 key sold |
| `TestOrdersOwnUserOnly` | A buys, B looks | B gets 404 for A's order and an empty list |

**End-to-end on production:** headless Edge, driven over the DevTools protocol. 43 of 44
checks passed in the full run. The 44th (the copy button) failed only because headless Edge
blocks clipboard reads on an unfocused page, and it passed in a separate run with focus
emulation. The run also found a real bug: logout was being overtaken by the login guard. It was
fixed in `a48d860`. Covered:
- The first payment response was dropped on purpose, so the order existed but the page saw a
  network error. Pressing Pay again sent the same key and got 200 with the same order. The
  account had 1 order.
- A double click sent 1 request.
- A forced 409 (another account bought a key first) bought nothing. The cart named the game and
  capped the line at the new stock.
- A bad token anywhere logged the user out and sent them to login, then back.

### Product page offers

- Offers come from the backend already ordered: in stock and cheapest first, sold out last.
- `keys_left` is exact (a count of unsold keys). "Add to cart" is capped at it, and sold-out
  rows are disabled.
- The store card shows the cheapest offer *that still has keys*, or "sold out" when none do.

## Run locally

You need Go 1.27+, Node 22+ and a Postgres database (I use a Neon branch; any Postgres 15+
with `pg_trgm` works).

```bash
# Backend
cd backend
cp .env.example .env        # set DATABASE_URL and JWT_SECRET (≥ 32 bytes)
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/0001_init.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/0002_search.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/0003_search_aliases.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/0004_order_idempotency.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f seed/seed.sql
go run .                    # then open http://localhost:8080/health
```

Go doesn't read `.env` files. Export the variables in your shell before `psql` and `go run`
(for PowerShell, [backend-log.md → How to run](docs/logs/backend-log.md#how-to-run) has a
one-liner).

```bash
# Frontend
cd frontend
cp .env.example .env        # VITE_API_URL=http://localhost:8080
npm install
npm run dev                 # http://localhost:5173
```

Tests: `go test ./...` in `backend/`. The DB tests skip unless `TEST_DATABASE_URL` points to a
separate database that has the migrations applied (never the main one; the tests refuse to run
if the two URLs match).

To refill demo stock, run `backend/scripts/refill_keys.sql`. It adds 10 keys to each offer
with fewer than 5 unsold, except the sold-out demo offer.

## Known limits

- **Covers and banners are placeholders** (placehold.co), not real game art.
- **Payment is simulated.** The card form is checked in the browser and never sent anywhere.
  A real provider would split checkout into: reserve the keys (pending) → charge → mark paid or
  failed, plus a job that releases expired reservations. One transaction can't stay open across
  an external call.
- **`-race` wasn't run.** It needs cgo and a C compiler, which this Windows machine doesn't
  have. The concurrency itself is covered by the DB tests above.
- **Test accounts exist in the production database** (`e2e-…@example.com`), along with their
  orders. They were left in place because the orders also feed "Best sellers".
- **Flat Go package.** It's fine at this size. With more features I'd split it into
  packages (`store`, `auth`, `orders`) behind small interfaces.
- **The token is in `localStorage`.** The API and frontend are on different sites, so a cookie
  would need `SameSite=None`, which browsers increasingly block. The trade-off is that an XSS
  could read the token. React escapes output and no `dangerouslySetInnerHTML` is used. The token
  expires after 24 h, and there's no server-side logout.
- **A reused `Idempotency-Key` with a different cart** returns the original order. The request
  body isn't compared.
- No rate limiting on login, and no email verification or password reset.

## Next steps

- A pending → paid flow with a real payment provider, and a job that releases expired reservations
- Rate limiting on auth endpoints, and refresh tokens or httpOnly cookies on one domain
- Checking that a repeated `Idempotency-Key` comes with the same request body
- Splitting the backend into packages, and running the tests with `-race` in CI (Linux)
- Real cover art, and order-history search and filters

## How I used AI

I built this with **Claude Code** (Claude Sonnet 5, then Claude Opus 5.5). Each step followed
the same loop:

1. **Propose:** Claude reads the code and docs, then proposes a short design.
2. **I decide:** I accept, change or reject it. The decisions are recorded in
   [decision.md](docs/logs/decision.md).
3. **Implement:** in small commits, tested against the real database and the deployed site.
4. **Explain:** Claude walks me through the parts I didn't know yet (pg_trgm scoring,
   `SKIP LOCKED`, the middleware chain, transaction failure cases), so I can explain every line.

The full sessions are exported verbatim in [docs/logs/sessions/](docs/logs/sessions/), with an
index in [docs/logs/ai-chat-log.md](docs/logs/ai-chat-log.md). The backend changelog is in
[docs/logs/backend-log.md](docs/logs/backend-log.md).
