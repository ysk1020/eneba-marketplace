# Goal

Implement marketplace web application.what

The 7 parts

1. Store: a page listing all products. Users can filter (platform like Steam/Xbox, region like EU/Global, price), sort (cheapest, newest…), and search by name.

2. Homepage: the main page built from blocks like a big banner, "Best sellers", "Deals". The content of each block comes from the backend. Nothing about which games to show is hardcoded in React.
3. Search: a search bar available on every page. It should still find "Cyberpunk 2077" if someone types "cyberpnk" or "cyber" (typos and partial names).
4. Product page: one game's page with its details plus a list of offers from different sellers (Seller A €29.99, Seller B €31.50…), so the buyer picks one.
5. Checkout: add to cart → "pay" (fake payment is fine) → receive the game key (e.g. XXXX-YYYY-ZZZZ).
6. Authentication: sign up and log in. Only logged-in users can check out and see their order history.
7. Eneba styling: it should look like eneba.com, with the same colors, fonts and look of the components.

### The user journey they drew

```
Homepage or Search → Product page → Cart → Checkout (must be logged in) → Payment → Order + key
```

# Stack

Frontend: React and TS

- I already know React, so I can spend my learning time on the backend instead.
- TypeScript catches mistakes in API data shapes (products, offers, orders) at compile time,
  and the assignment lists it as preferred.
- Vite for fast setup and builds.

Backend: Go, REST

- I didn't know PHP or Go before this, so I picked the one I can learn fastest and explain best.
- Go is a small, explicit language: routes, queries and errors are all written out,
  with no framework "magic". That matters because I need to explain every line of my code.
- The standard library (net/http) covers most of what a REST API needs, so few dependencies.
- REST over GraphQL: simpler to build and debug in a short time, and my data needs
  (list, filter, get by id, create order) fit REST well.
- No framework (no Gin, Echo or GORM): plain net/http for routing, plain SQL through pgx,
  plain .sql migration files. Go has no Django-style all-in-one framework anyway, and at my
  level I'd rather learn the backend basics (routing, middleware, JSON, SQL, transactions)
  directly with simple tools before relying on frameworks that hide them. The only libraries
  are pgx (Postgres driver), bcrypt (password hashing) and golang-jwt (sessions).

Database: PostgreSQL

- The data is relational: products have many offers, orders have many items,
  each sold item gets one key. That fits tables with foreign keys well.
- Transactions let me assign a key to an order safely, so two buyers can't get the same key.
- The pg_trgm extension gives typo-tolerant search inside the database,
  with no separate search service like Elasticsearch.
- I already have SQL experience from previous projects.

Deploy:

- Frontend: Vercel (free, built for static React apps)
- Backend: Render (supports Go natively)
- Database: Neon (free Postgres that doesn't expire, unlike Render's free DB)

Repo: one monorepo (`frontend/`, `backend/`, `docs/`)

- The assignment asks for "GitHub link(s)", so one repo or several are both allowed.
- I'm working alone for 7 days: one repo means one git history that shows the whole
  project, and no keeping several repos in sync.
- Render and Vercel can each deploy from a subfolder of the same repo.
- The database doesn't need a repo; its schema lives in `backend/migrations/`.

# Scope

The assignment says shortcuts are allowed and a few features done extensively beat many
fitting minimal requirements. "Time spent" is a bad unit to plan by here (I'm learning Go as
I go, so estimates would be guesses). Instead I'm scoping by **what breaks a buyer's trust if
it's shallow** — i.e. depth goes where a shortcut would be most visible to someone evaluating
this as a marketplace, not where a task happens to take longer.

## Deep (one pick per skill dimension, not three of the same kind)

- **Search** — the only feature the spec gives a concrete quality bar for ("cyberpnk" should
  still find Cyberpunk 2077), and it's reused by both the Store filters and the global search
  bar, so depth here pays off more than once. Depth = pg_trgm similarity + ranking,
  debounced search-as-you-type, same engine from navbar and Store page.
- **Checkout → key fulfillment** — the actual marketplace trust moment: a buyer pays and
  gets a key. A bug here (double-sold key, lost order) is the worst shortcut to be caught on.
  Depth = a DB transaction that locks/assigns a key atomically, idempotent payment
  confirmation, order history that stays correct even on retry.
- **Product page / multi-seller offers** — the line in the spec that names the business model
  ("so a buyer can compare and choose"). Multiple sellers per product with distinct
  price/condition/stock, sorted by price, is what makes this a marketplace instead of a store.

These three cover three different skills (search/data, backend correctness, domain
modeling) rather than three deep dives in the same muscle.

## Simple but real (functional, not stubbed)

- **Homepage blocks** — the spec cares about the architecture (backend-driven, nothing
  hardcoded in React), not block variety. One generic `/homepage` endpoint returning typed
  sections (banner, best-sellers, deals) is enough; the win is "frontend renders whatever
  it's given," not building many block types.
- **Auth** — email + password, hashed, JWT/session cookie, just enough to gate checkout and
  order history. No email verification, OAuth, or password reset.
- **Store catalog/filters** — inherits the Search engine, so the page itself is just
  grid + filter UI + pagination, no infinite scroll or virtualization.
- **Eneba styling** — not a time slot, a constant tax applied to every screen touched.
  Treated as a non-negotiable baseline (reuse Eneba's palette/type scale/components
  everywhere) rather than a deep-dive target.

## Skip entirely (not asked, no signal to an evaluator)

Real payment gateway, seller/admin dashboard, reviews/ratings, wishlists, recommendations,
i18n/multi-currency, mobile responsiveness beyond basic.

## Add last, only if time remains

Order history filtering/search, "related products" on the product page, nicer
empty/loading/error states, rate-limiting on auth.
