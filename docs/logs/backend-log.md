# Backend Log

Running record of the Go backend: what exists, how the parts connect, and what changed when.
Plan and phases: [../plan.md](../plan.md). Schema: [../data-model.md](../data-model.md).

## Current state

### Layout

Flat: every `.go` file is in `backend/` and starts with `package main`, so they all form one
package and call each other's functions directly, with no imports between them.

| File | Status | Holds |
|---|---|---|
| `go.mod` | done | Module `github.com/ysk1020/eneba-marketplace/backend`, Go 1.27.4 |
| `main.go` | working | Reads env vars (`DATABASE_URL` and `JWT_SECRET` required), opens the DB pool, defines `app`, builds the middleware chain, starts the HTTP server |
| `db.go` | working | `openDB`: creates the pgx pool and pings it |
| `routes.go` | working | Every route (protected ones wrapped in `requireAuth`), plus `handleHealth` (pings the DB) |
| `middleware.go` | working | `withCORS`, `withLogging`, `requireAuth`, `userIDFrom` |
| `respond.go` | working | `writeJSON`, `writeError`, `readJSON` (1 MB limit, unknown fields rejected) |
| `.env.example` | done | Env vars with dummy values |
| `models.go` | working | `ProductCard`, `ProductList`, `ProductDetail`, `Offer`, `Seller`, `User`, `AuthResponse`, `Order`, `OrderItem` |
| `products.go` | working | `GET /products` (filters, sort, pagination) and `GET /products/{slug}` (product page with offers) |
| `requests.http` | working | Example calls for VS Code's REST Client extension |
| `homepage.go` | working | `GET /homepage`: `buildHomepage` plus one builder per block (banners, best sellers, deals) |
| `homepage_test.go` | working | Unit tests for block failure isolation (fake builders, no DB) |
| `auth.go` | working | Register, login, `GET /me`, issuing and checking JWTs |
| `auth_test.go` | working | No DB: `requireAuth` against good/bad/expired/forged tokens, CORS preflight, input rules |
| `search.go` | placeholder | Phase 4: pg_trgm search |
| `orders.go` | working | Checkout transaction (`POST /orders`), order history (`GET /orders`, `GET /orders/{id}`) |
| `orders_test.go` | working | Needs `TEST_DATABASE_URL`: last-key race, idempotency race, other users' orders → 404 |
| `migrations/0004_order_idempotency.sql` | applied on Neon | `orders.idempotency_key` + `UNIQUE (user_id, idempotency_key)` |
| `migrations/0001_init.sql` | applied on Neon | All 8 tables from data-model.md |
| `migrations/0002_search.sql` | applied on Neon | `pg_trgm` extension + trigram index on `products.name` |
| `migrations/0003_search_aliases.sql` | applied on Neon | `products.search_aliases` + its trigram index |
| `seed/seed.sql` | applied on Neon | 40 products, 4 sellers, 2–4 offers each, 5 keys per offer, 3 banners, 12 past paid orders |

### Endpoints

| Method | Path | Auth | Handler | Returns |
|---|---|---|---|---|
| GET | `/health` | no | `app.handleHealth` (routes.go) | 200 `{"status":"ok","database":"ok"}`, or 503 `{"status":"error","database":"unreachable"}` |
| GET | `/products` | no | `app.handleListProducts` (products.go) | 200 `ProductList` (items, page, page_size, total, total_pages); 400 `{"error":…}` on bad input |
| GET | `/products/{slug}` | no | `app.handleGetProduct` (products.go) | 200 `ProductDetail` with `offers`; 404 `{"error":"product not found"}` |
| GET | `/homepage` | no | `app.handleHomepage` (homepage.go) | 200 `{"blocks":[…]}` in display order; 500 only if every block fails |
| POST | `/auth/register` | no | `app.handleRegister` (auth.go) | 201 `{token, user}`; 400 bad email/password; 409 email taken |
| POST | `/auth/login` | no | `app.handleLogin` (auth.go) | 200 `{token, user}`; 401 `invalid email or password` |
| GET | `/me` | yes | `app.handleMe` (auth.go) | 200 `User`; 401 |
| POST | `/orders` | yes | `app.handleCreateOrder` (orders.go) | 201 `Order`; 200 same order for a repeated `Idempotency-Key`; 400; 409 not enough keys |
| GET | `/orders` | yes | `app.handleListOrders` (orders.go) | 200 `{"orders":[…]}`, own orders only, newest first |
| GET | `/orders/{id}` | yes | `app.handleGetOrder` (orders.go) | 200 `Order`; 404 if missing or someone else's |

### How a request flows

```
browser
  → http.Server            main.go      (port from PORT, 5s header timeout)
  → withCORS               middleware.go (answers OPTIONS preflight itself, sets CORS headers)
  → withLogging            middleware.go (logs method, path, duration)
  → ServeMux               routes.go    (matches "METHOD /path")
  → requireAuth            middleware.go (protected routes only: 401, or user id into the context)
  → handler                routes.go / feature file
  → writeJSON / writeError respond.go
```

`requireAuth` wraps single routes in `routes.go`, not the whole server, so public routes never
run it. Each layer is a function that takes the next handler and returns a new one; a layer
either answers itself (CORS preflight, 401) or calls `next.ServeHTTP`. `requireAuth` passes the
user id on with `r.WithContext(context.WithValue(…))` under an unexported key type, and handlers
read it with `userIDFrom(r.Context())`.

CORS is the outer layer on purpose: the browser's OPTIONS preflight is answered before it
reaches the router, which would otherwise reply 405 because routes are registered as `GET`/`POST`.

### Env vars

| Name | Default | Used by | Since |
|---|---|---|---|
| `PORT` | `8080` | main.go (Render sets this itself) | Phase 0 |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | withCORS (set to the Vercel URL in production) | Phase 0 |
| `DATABASE_URL` | — (required, server exits without it) | main.go → `openDB` | Phase 1 |
| `JWT_SECRET` | — (required, ≥ 32 bytes, server exits without it) | main.go → `issueToken` / `parseToken` (auth.go) | Phase 5 |
| `TEST_DATABASE_URL` | — (tests skip without it) | `orders_test.go` only; a Neon test branch, never production | Phase 5 |

### Connections

| To | Status |
|---|---|
| Frontend (Vite dev server / Vercel) | `https://eneba-marketplace-hw.vercel.app` calls the API through `frontend/src/api/client.ts` using `VITE_API_URL`; CORS allows `FRONTEND_ORIGIN`. Tested in a browser on 2026-12-10 (see the "Production deploy fixed" entry) |
| Postgres (Neon, used for both dev and prod) | Connected via pgx pool (`db.go`) to Neon project `lucky-field-23103570`, branch `production`, direct host. `/health` verified ok. Migrations and seed applied |
| Render | `https://eneba-marketplace-dfqu.onrender.com`, deployed from `main` (Root Directory `backend`). `FRONTEND_ORIGIN = https://eneba-marketplace-hw.vercel.app` |

### Dependencies

| Package | Version | Why |
|---|---|---|
| `github.com/jackc/pgx/v5` | v5.13.0 | Postgres driver + `pgxpool` connection pool |
| `golang.org/x/crypto` | v0.61.0 | `bcrypt` for password hashes |
| `github.com/golang-jwt/jwt/v5` | v5.4.0 | Signing and checking login tokens |

The other entries in `go.mod`/`go.sum` are these packages' own dependencies.

### How to run

One Neon database is used for both local dev and production (no local Postgres).

**1. Create the Neon project** (console.neon.tech)
- Create project. Pick the newest Postgres version offered.
- For the region, pick an EU one (e.g. AWS Frankfurt) and later put the Render service in the
  same region so queries don't cross continents.
- Keep the default database (`neondb`) and role.

**2. Copy the connection string**
- Project dashboard → **Connect**. Choose branch `main` and database `neondb`.
- Turn **Connection pooling off**. That gives the direct host, without `-pooler` in it.
  The Go app already pools with pgxpool, and migrations should run on a direct connection.
- Copy the string. It looks like
  `postgresql://neondb_owner:<password>@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`.

**3. Save it in `backend/.env`** (git-ignored by the root `.gitignore`; never commit it):
```
PORT=8080
FRONTEND_ORIGIN=http://localhost:5173
DATABASE_URL=<paste the Neon string>
```

**4. Load `.env` into the PowerShell session** (Go doesn't read `.env` itself; repeat in each new terminal):
```
cd backend
Get-Content .env | Where-Object { $_ -match '^\s*[^#].*=' } | ForEach-Object { $k, $v = $_ -split '=', 2; Set-Item "env:$($k.Trim())" $v.Trim().Trim('"') }
```
It skips comment and blank lines. It splits each line on the first `=` only, because the URL
itself contains `=`. It strips surrounding double quotes, because `.env` values are often
written as `KEY="value"`.

Without that strip, Go receives `"postgresql://…"` with the quotes, and pgx no longer sees it as
a URL. It falls back to its defaults and tries `localhost` with your Windows user name.
`psql $env:DATABASE_URL` still works in that case, because Windows' argument parsing removes the
quotes before psql sees them, which makes the problem easy to miss.

**5. Run the SQL against Neon** with the installed psql (faster than pasting into the Neon SQL editor):
```
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f migrations/0001_init.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f migrations/0002_search.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f migrations/0003_search_aliases.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f migrations/0004_order_idempotency.sql
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f seed/seed.sql
```
psql needs outbound port **5432**. Some networks block it (it happened on 2026-12-10: psql
timed out while port 443 to the same host worked). Workarounds: another network, such as a
phone hotspot, or paste the SQL into the Neon console's SQL editor, which runs over HTTPS.
`ON_ERROR_STOP=1` makes psql stop at the first error and exit non-zero. Without it, psql keeps
going after a failure and the error is easy to miss. Migrations run once each, in order;
`seed.sql` can be re-run any time (it empties every table first).

Quick check:
```
psql $env:DATABASE_URL -c "select count(*) from products;"   # expect 40
```

**6. Start the server and check health**
```
go run .
```
Open http://localhost:8080/health → expect `{"database":"ok","status":"ok"}`.

If something fails:
- **The first request after a while is slow:** Neon's free tier suspends the compute after
  about 5 minutes idle and takes a moment to wake.
- **`JWT_SECRET must be set and at least 32 bytes long`:** add it to `backend/.env` (the
  generator command is in `.env.example`) and reload the file.

**7. Tests**
```
go test ./...                                          # all; DB tests skip without TEST_DATABASE_URL
go test -count=20 -v -run 'Checkout|OrdersOwnUserOnly' .   # the DB tests, 20 times each
```
- `TEST_DATABASE_URL` in `backend/.env` is a Neon **branch** (Branches → Create branch from
  `production`, then its direct string). The tests create their own seller, product, offer, keys
  and users with unique names, and delete them afterwards.
- The tests refuse to run if `TEST_DATABASE_URL` equals `DATABASE_URL`.
- The branch must have every migration. A branch made from `production` after a migration was
  applied inherits it; a later migration has to be run on the branch too.
- `-race` needs cgo and a C compiler (gcc). This Windows machine has none, so the tests run
  without it. WSL Ubuntu has gcc but no Go.

**Neon CLI (alternative to steps 1–2).** In the repo root, `neon init` (after `neon login`)
links the project and writes its variables to `.env.local`:
- `DATABASE_URL`: the pooled string.
- `DATABASE_URL_UNPOOLED`: the direct string, which is the one the Go app should use.

`.env.local` and `.neon` are git-ignored. `backend/.env` remains the file the app is run with.

### How the database connection works (pgx pool)

- **Why a pool.** Opening a Postgres connection is slow (network round-trips, auth, TLS on Neon).
  A pool opens connections once and lends them out. A handler borrows one for a query and
  gives it back when the query finishes.
- **Concurrency.** Go's HTTP server runs every request in its own goroutine. One shared
  connection can only run one query at a time, so concurrent requests would queue. The pool
  holds several connections (pgx default: the larger of 4 and the CPU count) and is safe to
  share across goroutines. If all are busy, the next query waits for one to free up.
- **Startup.** `pgxpool.New` only parses the URL and sets up the pool; it doesn't connect yet.
  `openDB` calls `Ping` right after, so a wrong password or host stops the server at
  startup with a clear error, instead of on the first request.
- **Timeouts.** Both pings run under a `context` deadline (5s at startup, 2s in `/health`).
  If the database hangs, the call gives up instead of blocking forever. In `/health` the
  context comes from `r.Context()`, so the ping is also cancelled if the browser disconnects.
- **Sharing it.** The pool lives in the `app` struct, and handlers are methods on `app`, so
  every handler reaches it as `a.db`. A struct was chosen over a global variable so the
  dependency is visible and a test can build an `app` with a test database.

## Changes

### 2026-12-04 — Phase 0 skeleton

- Replaced the empty `go.mod`/`go.sum` with `go mod init github.com/ysk1020/eneba-marketplace/backend`.
- Chose a flat layout (one folder, `package main`) over `cmd/` + `internal/`: about 10 files
  don't need packages, and it's simpler to learn and explain.
- Added `main.go`, `routes.go`, `middleware.go`, `respond.go`, `.env.example` with working code:
  one `GET /health` route behind CORS + logging middleware.
- Added placeholder files for later phases (`package main` + a note of what goes there) and an
  empty `migrations/` folder.
- Checked: `gofmt`, `go vet`, `go build` pass. Not yet checked: running the server and calling
  `/health`.

### 2026-12-04 — Frontend → backend connection

- Frontend reads the API base URL from `VITE_API_URL` (`frontend/.env`, git-ignored;
  `frontend/.env.example` committed). Vite only exposes env vars prefixed `VITE_`, and bakes
  them in at build time, so on Vercel it must be set before the build.
- `frontend/src/vite-env.d.ts` types `VITE_API_URL` as a string.
- `frontend/src/App.tsx` replaced the Vite starter page with a health check: fetches
  `${VITE_API_URL}/health` on load and shows loading / connected / unreachable (with the reason).
  Uses an AbortController so the request is cancelled if the component unmounts.
- Checked: `tsc -b` and `eslint` pass. Not yet checked in a browser.

### 2026-12-08 — Phase 1: schema, seed, database connection

- data-model.md: removed `order_items.product_key_id`. The item ↔ key link now lives only in
  `product_keys.order_item_id` (`UNIQUE`), and `order_items` has one row per key bought.
  Reasons: one copy can't disagree with itself, claiming already happens on the key row, and it
  removes a circular foreign key between the two tables.
- `migrations/0001_init.sql`: all 8 tables. Choices:
  - `bigint` identity ids
  - `text` + `CHECK` instead of Postgres enum types, so adding a value is a one-line change
  - `numeric(10,2)` for money
  - `UNIQUE (product_id, seller_id)`: one offer per seller per product
  - `CHECK compare_at_price > price`
  - a partial index on unsold keys (`WHERE order_item_id IS NULL`)
  - indexes for order history lookups
  - the whole file runs in one transaction
- `migrations/0002_search.sql`: `pg_trgm` extension + GIN trigram index on `products.name`.
- `seed/seed.sql`:
  - 40 products across steam/xbox/psn/epic and eu/global, and 4 fictional sellers.
  - Offers, keys and deals are generated by short rules (explained in comments) rather than
    hand-written rows.
  - 3 banners.
  - 3 seed buyers who can't log in, and 12 past paid orders created through the same
    "cheapest offer with stock → order item → claim key" steps checkout will use.
  - Cyberpunk 2077 (steam) sells 5, which empties its cheapest offer: an out-of-stock seller
    to show in Phase 6.
  - Empties all tables first, so it can be re-run.
- Go: added `jackc/pgx/v5` and `db.go` (`openDB`: create pool + ping).
  - `main.go` requires `DATABASE_URL` and stores the pool in a new `app` struct.
  - Routes and handlers became methods on `app`.
  - `/health` now pings the DB and returns 503 if it's unreachable.
  - `.env.example` now lists `DATABASE_URL`.
- Checked: `go mod tidy`, `gofmt`, `go vet` and `go build` pass. Not yet checked: running the
  migrations and seed on a real Postgres, or calling `/health` with a live DB. The local
  Postgres needs a password, which I don't have.

### 2026-12-08 — Product descriptions, Neon for dev and prod

- Added `products.description` (`text NOT NULL`) to data-model.md and `0001_init.sql`.
  `0001_init.sql` was edited in place rather than adding a migration, because it hadn't been
  run on any database yet.
- `seed.sql`: 29 short descriptions (1–2 sentences, written for this project), one per game,
  shared by its platform versions. They are joined with `LEFT JOIN` so that a game missing from
  the list makes the insert fail on `NOT NULL` instead of quietly dropping the product.
- Removed a stray `c` line from `.gitignore` (it ignored anything named `c`). Confirmed with
  `git check-ignore` that `backend/.env` and `frontend/.env` are ignored.
- Decision: no local Postgres. One Neon database for both local dev and production, so there's
  no local password or reset to manage. Trade-off: local testing writes to the same data the
  deployed app shows, which is acceptable for demo data that `seed.sql` can rebuild.
- Uses Neon's direct (unpooled) connection string, because the app already pools with pgxpool.
  Steps are under "How to run".
- Not yet checked: everything in this entry depends on the Neon project, which is still to be
  created.

### 2026-12-08 — Neon project connected

- Followed Neon's agent setup prompt:
  - Installed the Neon CLI globally (`npm i -g neon`, v9.15.3) and ran `neon login`.
  - Ran `neon init --agent claude-code --org-id … --project-id lucky-field-23103570 --no-config`
    from the repo root.
  - `--no-config` skipped `neon.ts` and the `@neon/*` JavaScript packages, which don't belong in
    a Go backend.
- What `neon init` did:
  - Wrote `.env.local` with pooled `DATABASE_URL`, `DATABASE_URL_UNPOOLED` and branch info.
  - Linked the project in `.neon`.
  - Added `.env.local` and `.neon` to `.gitignore`.
  - Installed the `neon-postgres` plugin for Claude Code at user scope. It takes effect after
    Claude Code restarts.
- `backend/.env` holds `DATABASE_URL` set to the direct (unpooled) string, since pgxpool
  already pools.
- Fixed the PowerShell `.env` loader to strip surrounding quotes. With `DATABASE_URL="…"`,
  Go got the quotes too, and pgx fell back to `localhost`.
- Checked: built the server, started it with `backend/.env` loaded, and called `/health` →
  `{"database":"ok","status":"ok"}`. Also checked that the `products` table doesn't exist yet:
  migrations and seed are still to be run.

### 2026-12-08 — Secrets check, schema and seed applied on Neon

- `backend/.env.example`: replaced the real Neon values with placeholders that show the format
  of the direct and pooled strings.
- Git checks:
  - `.env.local`, `.neon` and `backend/.env` are all git-ignored. The only tracked env file is
    `backend/.env.example`.
  - The real password was never committed. `backend/.env.example` appears in one commit
    (`f82a907`).
  - `git log --all -S "neon.tech"` and `-S "npg_"` (Neon's password prefix) find no commit in
    any branch.
- Ran `0001_init.sql`, `0002_search.sql` and `seed.sql` against Neon with `psql -v ON_ERROR_STOP=1`.
  All three succeeded.
- Verified on Neon:

  | products | sellers | offers | deals | keys | unsold keys | orders | order items | banners |
  |---|---|---|---|---|---|---|---|---|
  | 40 | 4 | 120 | 10 | 600 | 583 | 12 | 17 | 3 |

  - The keys add up: 120 offers × 5 = 600, and 600 − 17 sold = 583 unsold.
  - `select name, similarity(name, 'cyberpnk') from products order by 2 desc limit 3` → all
    three Cyberpunk 2077 products (steam, xbox, psn) at 0.41, above pg_trgm's default match
    threshold of 0.3.
    Note for Phase 4: products with the same name tie, so ranking needs a tie-breaker.
    `similarity` scores a short partial query like "cyber" against the whole name, so
    `word_similarity` may suit partial names better.
  - Best sellers (paid order items per product): Cyberpunk 2077 steam 5, Baldur's Gate 3 3,
    Elden Ring 3, GTA V 2, Hogwarts Legacy 2.
  - Cyberpunk 2077 (steam) offers: GameDrop €29.99 with 0 keys left (sold out by the seed),
    NordicKeys €32.04 with 5 left, KeyVault €33.84 with 5 left.

### Password reset (to do, by hand)

The Neon password appeared in the AI chat. That chat is exported into
`docs/logs/sessions/`, so the password has to be reset before the export is pushed. Steps:

1. console.neon.tech → project `my-first-project` → **Branches** → `production` →
   **Roles & Databases** tab.
2. On the `neondb_owner` row, open the **⋯** menu → **Reset password** → confirm. The old password
   stops working immediately.
3. Copy the new connection string: dashboard → **Connect**, pooling **off**. Then update:
   - `backend/.env`: `DATABASE_URL`, the app's direct string.
   - `.env.local` (repo root): run `neon init -y --agent claude-code --org-id org-summer-heart-20162713 --project-id lucky-field-23103570 --no-config`
     from the repo root again, or replace the values in `DATABASE_URL` and `DATABASE_URL_UNPOOLED` by hand.
   - Later, on Render: the `DATABASE_URL` environment variable (not deployed yet).
   - Not `backend/.env.example`: it only holds placeholders.
4. Reload `backend/.env` in the terminal with the loader, then `go run .` and check `/health`.

### 2026-12-08 — Neon re-checked after updating backend/.env

- `/health` reports the database ok with the updated `backend/.env` (confirmed by hand).
- Did not re-run the migrations or the seed. They were already applied earlier the same day,
  and `0001`/`0002` are one-time files: running them again fails with "already exists" and rolls
  back. Checked the current state instead:

  | products | offers | product_keys | orders | pg_trgm | trigram index |
  |---|---|---|---|---|---|
  | 40 | 120 | 600 | 12 | 1.6 | present |

  - `similarity(name, 'cyberpnk')` top 3 are still the three Cyberpunk 2077 products at 0.41.
- Rule for later: to reset the demo data, re-run only `seed/seed.sql`. Re-running the migrations
  would need the tables dropped first.

### 2026-12-08 — Deploy setup (Render + Vercel)

Code changes:
- `frontend/vercel.json`: SPA rewrite, `/(.*)` → `/index.html`. Vercel serves real files
  (`/assets/…`) first and only rewrites paths with no file. So refreshing on a client-side route
  like `/product/42` loads the app instead of Vercel's 404.
- `frontend/src/App.tsx`: the health check now also shows the `database` field from `/health`.
  The live page reads "Backend connected · database ok".
- Checked: `npm run build` (what Vercel runs), `npm run lint`, and
  `go build -tags netgo -ldflags '-s -w'` (Render's build command) all pass.

Steps (done by hand in the dashboards; the code must be committed and pushed to `main` first,
because both services deploy from GitHub):

**1. Render: backend web service.** dashboard.render.com → **New +** → **Web Service** →
connect GitHub → pick `ysk1020/eneba-marketplace`.

| Field | Value |
|---|---|
| Name | `eneba-api` (gives `https://eneba-api.onrender.com`, or a suffixed name if taken) |
| Language | Go |
| Branch | `main` |
| Region | Frankfurt (EU Central), same region as Neon |
| Root Directory | `backend` |
| Build Command | `go build -tags netgo -ldflags '-s -w' -o app` |
| Start Command | `./app` |
| Instance Type | Free |
| Health Check Path (Advanced) | `/health` |

Notes on the build:
- Go version: nothing to set. Render reads `go 1.27.4` from `go.mod`, and Go's toolchain
  switching downloads that version if the installed one is older.
- `-tags netgo` uses Go's own DNS resolver instead of the system C library's.
- `-ldflags '-s -w'` strips debug info, making the binary smaller.

Environment variables:

| Key | Value |
|---|---|
| `DATABASE_URL` | Neon **direct** string, pasted **without quotes** |
| `FRONTEND_ORIGIN` | `http://localhost:5173` for now; replaced in step 3 |
| `JWT_SECRET` | random value; not used until Phase 2 |

- Don't set `PORT`. Render sets it, and `main.go` already reads it.
- Render stores values literally. Pasting `"postgresql://…"` with the quotes sends the quotes to
  Go too, and the server falls back to `localhost` (the same bug as the `.env` loader).
- Generate the `JWT_SECRET` in PowerShell:
  ```
  $b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
  ```

If the build log says `go.mod file not found in current directory or any parent directory`,
**Root Directory** isn't set: Render built from the repo root, which has no `go.mod`. This
happened on the first deploy (commit `54a55d0`, which does contain `backend/go.mod`). The fix is
**Settings → Build & Deploy → Root Directory** = `backend` → **Save**, then
**Manual Deploy → Deploy latest commit**.

Then **Create Web Service**. The log should end with `listening on :10000`. Open
`https://<render-name>.onrender.com/health` → `{"database":"ok","status":"ok"}`.

**2. Vercel: frontend.** vercel.com → **Add New…** → **Project** → import
`ysk1020/eneba-marketplace`.

| Field | Value |
|---|---|
| Root Directory | **Edit** → `frontend` |
| Framework Preset | Vite (detected) |
| Build / Output | defaults: `npm run build`, `dist` |
| Env var `VITE_API_URL` | `https://<render-name>.onrender.com`, no trailing slash, no quotes |

**Deploy**. The site gets `https://<project>.vercel.app`.

`VITE_*` variables are baked in at build time. Changing one later only takes effect after
**Deployments → ⋯ → Redeploy**.

**3. Render: allow the Vercel origin.** Service → **Environment** → edit `FRONTEND_ORIGIN` →
`https://<project>.vercel.app`, exactly: `https`, no trailing slash, no path. Then
**Save, rebuild, and deploy**.

**4. Check.**
- Open the Vercel URL → "Backend connected · database ok".
- Open `https://<project>.vercel.app/anything` → the same app page, not a 404 (proves the
  rewrite).
- On the free tiers, the first visit after a quiet spell is slow: Render sleeps after about
  15 minutes idle (up to about a minute to wake), and Neon suspends after about 5 minutes. The
  page shows "Checking backend…" until it's up.

### What a CORS error looks like

`withCORS` always answers with `Access-Control-Allow-Origin: <FRONTEND_ORIGIN>`. The browser
compares that string exactly with the page's origin (scheme + host + port). If they differ:

- **Page:** "Backend unreachable: Failed to fetch". JavaScript only gets a generic `TypeError`
  with no details.
- **Console (F12):**
  `Access to fetch at 'https://eneba-marketplace-dfqu.onrender.com/health' from origin 'https://eneba-marketplace-hw.vercel.app' has been blocked by CORS policy: The 'Access-Control-Allow-Origin' header has a value 'http://localhost:5173' that is not equal to the supplied origin.`
- **Network tab:** the request shows as a CORS error, but the server did answer (200). Render's
  log shows a normal `GET /health` line. The backend worked; the browser refused to hand the
  response to the page.
- **Usual causes:**
  - A trailing slash (`https://x.vercel.app/` ≠ `https://x.vercel.app`).
  - `http` vs `https`.
  - Still on the step-1 value `http://localhost:5173`.
  - Opening a Vercel **preview** URL (different hostname) instead of the production one.
- **How it differs from other failures:**
  - DB down → "HTTP 503". The CORS headers are still sent, because `withCORS` is the outer
    layer.
  - Wrong `VITE_API_URL` → "Failed to fetch" too, but the console shows a network/DNS error
    or a 404, not a CORS message.
  - Render asleep → it just stays on "Checking backend…" for a while.
- **Debug from a terminal** (curl doesn't enforce CORS, so it shows what the server sends):
  ```
  curl.exe -i https://<render-name>.onrender.com/health
  ```
  Then compare the `Access-Control-Allow-Origin` line with the Vercel URL.

### 2026-12-09 — Phase 2: GET /products (store catalog)

Approach agreed before coding (choices confirmed: integer cents, sold-out products last with
no price, repeatable `platform`/`region`).

**Query parameters**

| Param | Example | Rule |
|---|---|---|
| `platform` | `?platform=steam&platform=xbox` | repeatable; must be steam/xbox/psn/epic |
| `region` | `?region=eu` | repeatable; must be eu/us/global |
| `min_price`, `max_price` | `?min_price=10&max_price=19.99` | euros, up to 2 decimals; min ≤ max |
| `q` | `?q=cyber` | name contains (case-insensitive); max 100 chars |
| `sort` | `?sort=price_asc` | `newest` (default), `price_asc`, `price_desc` |
| `page`, `page_size` | `?page=2&page_size=10` | page ≥ 1; page_size 1–48, default 24 |

Anything invalid → 400 `{"error": "..."}`. Unknown parameters are ignored.

**How it works**
- **Optional filters.** `parseProductQuery` collects fixed SQL conditions written in the code and
  a separate list of values. `add("p.platform = ANY($%d)", platforms)` appends the value and
  numbers its placeholder. User text never becomes SQL: a
  `q='; DROP TABLE products;--` request is just a search with 0 results.
- **One price per product.** A `LEFT JOIN LATERAL` subquery runs once per product and picks its
  cheapest offer that still has an unsold key (`best`). `count(*) OVER ()` counts all in-stock
  offers before `LIMIT 1`. `LEFT` keeps products where every offer is sold out, with a `NULL`
  price.
  - Example: Cyberpunk 2077 (Steam) shows 3204 (NordicKeys €32.04), not GameDrop's sold-out
    €29.99.
  - Price filters compare `best.price * 100` with the requested cents, so they match what the
    card shows.
- **Sort.** `ORDER BY` can't use placeholders, so a whitelist map turns `sort` into fixed SQL.
  Every option ends with `p.id`, so the order is unique and pages don't overlap. That matters
  because the seed gave all products the same `created_at`. `NULLS LAST` puts sold-out products
  at the end.
- **Pagination.** `LIMIT`/`OFFSET`, with the values passed as placeholders. The total comes from
  a separate `count(*)` over the same `FROM` + `WHERE`, so a page past the end still reports
  the right total. Offset was chosen over keyset because the store has numbered pages, a
  "page N of M" total and only 40 products.
- **`q` (Phase 2 version).** `ILIKE '%…%'` with `\`, `%` and `_` escaped, so `?q=%25` (a literal
  `%`) matches nothing instead of everything. Typo tolerance comes in Phase 4.
- **JSON.** Money is integer cents (`price_cents`, `compare_at_price_cents`); `null` means no
  seller has stock. `items` is always an array (`[]`, never `null`). `description` isn't in the
  list; it belongs to the product page.

**Checked** (server run locally against Neon, every request in `requests.http`):
- No filters: total 40, 2 pages of 24.
- `page=2&page_size=10`: ids 30→21, no overlap with page 1.
- `page=99`: `items: []`, total still 40.
- `platform=steam&platform=xbox&region=eu`: 5 products, all steam/xbox and eu.
- `min_price=10&max_price=20&sort=price_asc`: 9 products, prices ascending, all between 1000
  and 2000.
- `price_desc`: 5524 first, 724 last.
- `q=cyber`: the 3 Cyberpunk products. Steam is at 3204 with `offer_count` 2.
- All 400 cases return the expected message: unknown platform, unknown sort, min > max,
  `1e3`, `page_size=500`.
- Not covered by real data: `NULLS LAST` for a fully sold-out product. No such product exists
  in the seed.
- `gofmt`, `go vet` and `go build` pass.

### 2026-12-09 — GET /products/{slug} (product page)

Approach agreed before coding: two queries, sold-out offers shown last (disabled in the UI),
exact `keys_left`, money in cents.

- **Two queries.** First the product by slug (`QueryRow`; `pgx.ErrNoRows` → 404), then its
  offers joined with sellers.
  - Why not one: a join would repeat the product on every offer row, and `json_agg` would move
    the response shape into SQL.
  - The extra round trip is about a millisecond.
  - The two reads aren't in a transaction. Stock can change between them, which is fine for a
    display page; checkout re-checks inside its own transaction.
- **Keys left.** `CROSS JOIN LATERAL (SELECT count(*) … WHERE k.offer_id = o.id AND k.order_item_id IS NULL) stock`.
  - Its `WHERE` matches the partial index `product_keys_unsold_idx`.
  - `CROSS` rather than `LEFT`, because `count(*)` always returns one row (0 included).
  - Changed from the proposal's subquery in `SELECT`: Postgres doesn't allow an output alias
    inside an `ORDER BY` expression, so `ORDER BY keys_left = 0` would fail. The lateral gives
    `stock.keys_left` a real name.
- **Order.** `ORDER BY stock.keys_left = 0, o.price, o.id`: in-stock first (`false` sorts
  before `true`), then cheapest, then by id. The first offer with keys is the same price the
  store card shows.
- **Errors.**
  - Unknown slug → 404 `{"error":"product not found"}`.
  - Product with no offers → 200 with `"offers": []`.
  - Other database errors → 500 `{"error":"could not load product"}`, details only in the
    server log.
  - The slug is only ever a placeholder value, so it needs no format check.
  - `GET /products/` (empty slug) is rejected by the Go router itself with a plain-text 404.
- **JSON.**
  - `ProductDetail` includes `description`.
  - Each `offers[]` item has `id` (the cart will store offer ids), `seller {id, name, rating}`,
    `price_cents`, `compare_at_price_cents` and `keys_left`.
  - `rating` is cast to `float8` and sent as a plain number, since it isn't money.

**Checked** against Neon:
- Cyberpunk 2077 (steam): NordicKeys 3204 (5 left), KeyVault 3384 (5 left), then GameDrop 2999
  (0 left) last.
- Stardew Valley: NordicKeys 724 with `compare_at_price_cents` 1118 and 4 left (one seeded
  sale), then 3 more sellers by price.
- `no-such-game` → 404 JSON.
- `x' OR '1'='1` → 404 JSON.
- `/products/` → router's plain-text 404.
- `GET /products` still works.
- `gofmt`, `go vet` and `go build` pass.

### 2026-12-09 — Phase 4: typo-tolerant search (pg_trgm) + aliases

Approach agreed before coding: `word_similarity` with the default 0.6 threshold, ILIKE for exact
substrings, aliases for abbreviations, relevance ranking, a 2-character minimum, and one engine
(`GET /products?q=`) for both the store and the navbar.

**How pg_trgm works.** It cuts text into 3-letter pieces ("trigrams"), padding word starts and
ends with spaces, and ignoring case. Two strings are similar when they share many pieces.
- `cyberpnk` → `"  c" " cy" cyb ybe ber erp rpn pnk "nk "`. It shares 7 of those 9 with
  "Cyberpunk 2077".
- A typo breaks only the few pieces around it, so most still match.

**`similarity` vs `word_similarity`, and why `<%`.**
- `similarity(a, b)` compares whole strings, so long names drag the score down.
  `witchr` vs "The Witcher 3: Wild Hunt" scores 0.21, below the `%` operator's 0.3 → missed.
- `word_similarity(q, name)` compares the query with the best-matching part of the name.
  The same pair scores 0.71.
- Its operator `q <% name` is true when `word_similarity >= pg_trgm.word_similarity_threshold`
  (default 0.6).
- Only operators can use the GIN index (functions can't), so the `WHERE` uses `<%` and `ILIKE`.
- Measured on Neon:
  - Every real typo tested scored 0.62–0.72.
  - Noise scored at most 0.43 (`of war` vs "Call of Duty: Modern Warfare III").
  - Nonsense (`asdfgh`) scored at most 0.14.
  - 0.5 matched exactly the same as 0.6, and 0.4 added noise (`of war` went from 2 to 7
    results).
  - So the default 0.6 was kept, which also means there's nothing to configure per connection.
- **Why GIN:** it's a lookup from each trigram to the rows containing it. Postgres fetches
  candidates for the query's trigrams, then rechecks them. It's fast to read and slower to
  write, which suits a catalog. With 40 rows Postgres still scans the whole table, because
  that's cheaper; the index pays off at thousands of products.

**What changed**
- `migrations/0003_search_aliases.sql`: `products.search_aliases text NOT NULL DEFAULT ''`
  plus a GIN trigram index.
  - Trigrams match spelling, not abbreviations: `gta` vs "Grand Theft Auto V" scores 0.25 and
    isn't a substring either.
- `seed.sql`: aliases for 15 games (24 products), matched by name so every platform version
  gets them: gta/gta5/gtav, rdr/rdr2, cod/mw3, tlou, bg3, tw3, cp2077, gow/gowr,
  fifa/fifa25/fc25, fh5, re4, diablo4/d4, spiderman2/spidey, harry potter.
  - Re-ran the seed on Neon. It rebuilds all the demo data, and there's only seed data so far.
- `products.go`, `q`:
  - Match: `(name ILIKE '%q%' OR search_aliases ILIKE '%q%' OR q <% name OR q <% search_aliases)`.
    The `%`, `_` and `\` in `q` are escaped for ILIKE. ILIKE guarantees exact substrings
    (`punk` scores exactly 0.60; `2077` is found as a substring), and `<%` adds typo tolerance.
  - New sort `relevance`, the default when `q` is present:
    `greatest(word_similarity(q, name), word_similarity(q, aliases)) DESC, similarity(q, name) DESC, best.price NULLS LAST, p.id`.
    The second key puts "God of War" (0.64) before "God of War Ragnarok" (0.35). The third puts
    the cheapest platform first when names tie.
  - `relevance` without `q` falls back to `newest` instead of failing.
  - `q` must be 2–100 characters after trimming. One character → 400.
  - `addArg` returns a value's placeholder number, so one search text can be used in several
    places (`WHERE` and `ORDER BY`).
  - The SQL templates write `<%%` because `fmt.Sprintf` treats `%` as a formatting directive.
- One engine: there's no `/search` endpoint. The navbar dropdown calls
  `GET /products?q=…&page_size=5`. The Store and "see all results" use the same URL with
  filters, sort and pages, so they can't disagree.

**Checked** on Neon through the API (relevance order; prices in cents):

| q | results |
|---|---|
| `cyberpnk` | Cyberpunk 2077 steam 3204, xbox 3349, psn 3524 (trigrams only, no substring) |
| `cyber` | same 3 |
| `witcher` / `witchr` | The Witcher 3 steam 1024, xbox 1174 |
| `gta` | Grand Theft Auto V steam 1524, psn 1824 (alias) |
| `asdfgh` | none |
| `elden rng` | Elden Ring steam, psn |
| `spiderman` | Marvel's Spider-Man 2 |
| `hogwarts lgacy` | Hogwarts Legacy steam, psn |
| `of war` | God of War, then God of War Ragnarok |
| `rdr2`, `cod`, `tlou`, `bg3`, `fifa` | the matching game (aliases) |
| `punk` | the 3 Cyberpunks |
| `cy` | 3 Cyberpunks, then Hogwarts Le**gacy** ×2 (substring, ranked lower) |

- `q=cyber&platform=xbox&platform=psn&sort=price_desc` → psn 3524, then xbox 3349.
- `sort=relevance` without `q` → newest (ids 40, 39, 38).
- `q=c` and `q=" c "` → 400 (minimum 2 characters).
- `sort=nope` → 400.
- `q=%%` and `q=_%` → 0 results (matched literally).
- `gofmt`, `go vet` and `go build` pass.

### 2026-12-09 — GET /homepage (backend-driven blocks)

Approach agreed before coding: an ordered list of typed blocks, one builder function per block,
best sellers from paid order items, deals by biggest discount, product blocks reusing the store
card.

- **Response.** `{"blocks": [...]}` in display order. Each block has `id` (a stable React key),
  `type` and `title` (`null` for the hero), plus `banners` or `products` depending on type.
  - `banner_carousel` → `banners[]`: `{id, title, image_url, product_slug|null}`.
  - `product_row` → `products[]`: the same `ProductCard` as `GET /products`, so the frontend
    reuses one card component.
- **Frontend contract.** The frontend picks a component by `type` from a lookup table and
  skips unknown types, so the backend can add a block before the frontend knows it.
- **One builder per block** (`bannersBlock`, `bestSellersBlock`, `dealsBlock`): each runs one
  query and returns one block. That's the spec's "each block gets content from its own source",
  inside one Go service.
  - `buildHomepage` runs them **one after another**.
  - A builder that fails is logged and skipped, and a block with no items is left out.
  - The endpoint returns 500 only when every builder failed.
  - `buildHomepage` takes the builders as a list, so `homepage_test.go` can test this with fake
    builders and no database.
- **Best sellers.** Paid order items counted per product over all time (`orders.status = 'paid'`,
  via `offers` to `products`). Only products with stock (`best.price IS NOT NULL`), so every
  card is buyable. Order: sold desc, then cheapest, then id. 8 max.
  - All time rather than "last 30 days": some seed orders are exactly 30 days old.
- **Deals.** Products whose card offer (the cheapest with stock) has a `compare_at_price`.
  Order: `(1 - price / compare_at_price)` desc, i.e. the biggest discount first. 8 max.
  - The deal must be on the offer the card shows, otherwise the badge would advertise a price
    the buyer can't get.
- **Banners.** `WHERE active ORDER BY sort_order, id`, with a `LEFT JOIN` to `products` for the
  slug.
- **Shared with the store** (moved out of the list handler):
  - `bestOfferJoin`: the cheapest-in-stock lateral subquery.
  - `productCardColumns` and `scanProductCards`: one card shape for every endpoint.
  - New card field `discount_percent`: `round((1 - price / compare_at_price) * 100)`, `null`
    when there's no deal. Calculated in SQL so the frontend only displays it. The store cards
    have it too.
- **Adding a block type:**
  1. Write a builder.
  2. Add it to the list in `handleHomepage`; list order = page order.
  3. A new `type` also needs one React component registered in the lookup table. A new
     `product_row` (e.g. "New releases" from the newest query) needs no frontend change.

**Next step (not done): load blocks in parallel.**
- Each builder could run in its own goroutine. A `sync.WaitGroup` would wait for all of them,
  and each goroutine would write only to its own slot (`results[i]`), so there's no shared
  write and no data race.
- The pgx pool hands each goroutine its own connection.
- Skipped for now: each query takes about a millisecond on Render ↔ Neon (same region), so the
  saving is a few ms. The homepage is in the "simple but real" scope, and the failure isolation
  above doesn't need concurrency.

**Checked** against Neon:
- **hero:** 3 banners in `sort_order`, linking to the cyberpunk, elden-ring and baldurs-gate-3
  slugs.
- **best_sellers:** Cyberpunk 2077 (5 sold), Elden Ring and Baldur's Gate 3 (3 each, cheaper
  first), GTA V and Hogwarts Legacy (2), Stardew Valley and Forza Horizon 5 (1).
- **deals:** 8 of the 10 seeded deals, biggest discount first (37% … 36%). Stardew (35%) and
  Hades are below the cut.
  - The seed gives every deal about the same discount (×1.6). Varying it would make the order
    more visible in a demo.
- `GET /products?q=stardew` → `discount_percent: 35`. A product without a deal →
  `discount_percent: null`.
- `go test` (3 tests: failed and empty blocks skipped in order; all failed → error; all empty
  → no error), `gofmt`, `go vet` and `go build` pass.

### 2026-12-10 — Production deploy fixed (Vercel repo, CORS origin)

After the frontend shell, homepage and store were pushed (`9f8dfc8`, `9732bab`, `74c5d32`), the
deployed site still didn't work. There were two separate problems, and either one alone would
break it.

**URLs.**

| Service | URL |
|---|---|
| Frontend (Vercel) | `https://eneba-marketplace-hw.vercel.app` |
| Backend (Render) | `https://eneba-marketplace-dfqu.onrender.com` |

The planned Render name `eneba-api` was already taken: `eneba-api.onrender.com` belongs to an
unrelated app. `eneba-marketplace.vercel.app` is also someone else's project. Always use the URLs
above.

**1. Vercel was connected to the wrong repo.**
- **Symptom:** the production URL kept serving the Phase 0 build (page title `frontend`, the
  health-check page) after the push.
- **Clue:** GitHub showed no deployments and no commit statuses for
  `ysk1020/eneba-marketplace`. Vercel posts both when it builds a repo, so it wasn't watching
  this one.
- **Cause:** the Vercel project was linked to a repo named `eneba-marketplace-hw` instead of
  `eneba-marketplace`. The project's name and domain (`eneba-marketplace-hw`) made the mix-up
  easy to miss.
- **Fix:** Vercel → project → Settings → Git: connect `ysk1020/eneba-marketplace`, with
  production branch `main` and Root Directory `frontend`, then redeploy.

**2. CORS: `FRONTEND_ORIGIN` didn't match the Vercel origin.**
- **Symptom:** `curl -i -H "Origin: https://eneba-marketplace-hw.vercel.app" …/health` returned
  `Access-Control-Allow-Origin: http://localhost:5173`, the step-1 value, so the browser would
  block every response.
- **Fix:** Render → Environment → `FRONTEND_ORIGIN = https://eneba-marketplace-hw.vercel.app`.
- **Trailing slash:** the value must have no trailing slash. A browser's `Origin` header is
  scheme + host only (`https://x.vercel.app`), and `withCORS` echoes `FRONTEND_ORIGIN`
  unchanged, so `https://x.vercel.app/` fails the browser's exact string comparison.
- `VITE_API_URL` on Vercel had the same trailing slash (`…onrender.com/`):
  - The Phase 0 code built `${VITE_API_URL}/health`, giving `…onrender.com//health`.
  - The new `api/client.ts` strips trailing slashes, so the value no longer matters there.
  - It was set without the slash anyway, to match the rule above.
- **Note:** `VITE_` variables are baked in at build time. Changing one on Vercel needs a redeploy
  to take effect.

**Checked on production**, 2026-12-10, in a real browser (Chrome driven by Playwright). The
bundle's API URL is `https://eneba-marketplace-dfqu.onrender.com` with no trailing slash, and
Render answers `Access-Control-Allow-Origin: https://eneba-marketplace-hw.vercel.app`. All 10
checks passed:
- **Health:** `/health` → `{"database":"ok","status":"ok"}`.
- **Homepage:** the real blocks render: 3 banners, "Best sellers" (7), "Deals" (8).
- **Store:** 40 products. Steam + Xbox, Europe, max €30, cheapest first → Red Dead Redemption 2,
  then Hogwarts Legacy, the same as calling the API directly. Page 2 by price high → low starts
  with Elden Ring.
- **Search:** `cyberpnk` from the header → the 3 Cyberpunk 2077 listings, sorted by best match.
- **Errors:** `min_price=50&max_price=10` shows the backend's 400 message. No other console
  errors.

### 2026-12-11 — Phase 5: auth (register, login, JWT) and checkout

Approach agreed before coding:
- Register logs the user in.
- Checkout has an idempotency key, unique per user.
- The DB tests run on a Neon branch.
- The frontend keeps the token in `localStorage`.

Full endpoint contracts are in [../api.md](../api.md).

**Auth (`auth.go`, `middleware.go`)**
- **Register.**
  - The email is trimmed, lowercased and must be a bare address. `mail.ParseAddress` alone
    accepts `Name <a@b.c>`, so the parsed address must equal the input.
  - Password: 8+ characters and ≤ 72 bytes (bcrypt ignores bytes past 72, and Go's bcrypt returns
    an error past it). Hashed with bcrypt at the default cost (10).
  - **No `SELECT` before the `INSERT`**: two simultaneous sign-ups could both pass it. The
    `UNIQUE` on `users.email` decides, and Postgres error `23505` becomes the 409.
- **Login.**
  - Unknown email and wrong password give the same 401 text.
  - An unknown email still runs one bcrypt compare against a dummy hash. Without it, that answer
    comes back about 50 ms faster and gives away which emails exist.
- **Token.**
  - HS256 JWT with `sub` = user id, `iat`, and `exp` = 24h.
  - Parsing pins the algorithm (`jwt.WithValidMethods(["HS256"])`), so an `"alg":"none"` token is
    rejected, and requires `exp`.
  - `JWT_SECRET` is required at startup and must be ≥ 32 bytes (HS256's key size).
- **`requireAuth`.**
  - Reads `Authorization: Bearer …` (scheme case-insensitive) and verifies the token.
  - Every failure gets the same 401 `{"error":"unauthorized"}` with `WWW-Authenticate: Bearer`.
  - On success it stores the user id in the request context under an unexported `ctxKey` type,
    so no other package can collide with it.
- **`/me`** reads the user from the database, so a token for a deleted user stops working.
- **CORS** now also allows the `Idempotency-Key` request header. It has to stay the outer
  layer: the browser's preflight for a request carrying `Authorization` has no token, and must not
  reach `requireAuth`.

**Checkout (`orders.go`)**, one transaction:
1. `INSERT` the order as `pending`, with `ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING id`.
2. For each offer, sorted by id:
   - Read the current price from `offers`, in cents.
   - Claim keys:
     ```sql
     SELECT id FROM product_keys WHERE offer_id = $1 AND order_item_id IS NULL
     ORDER BY id LIMIT $2 FOR UPDATE SKIP LOCKED
     ```
   - Too few rows → return a 409 error, and the deferred `Rollback` undoes everything.
3. For each key: insert an `order_items` row with `price_at_purchase`, then
   `UPDATE product_keys SET order_item_id = … WHERE id = … AND order_item_id IS NULL`, checking
   that exactly 1 row changed.
4. Simulated payment: `status = 'paid'` and `total_amount` set.
5. `COMMIT`. Then the order is read back with its keys, using the same query as the
   order-history endpoints.

Details:
- **Input.** Lines are validated, repeated offers merged, and lines sorted by offer id. A fixed
  locking order means two checkouts can't wait on each other in a cycle.
- **Cents.** Money is computed in integer cents in Go. The database stores `numeric(10,2)`, so
  values go in as `$n::numeric / 100` and come out as `(x * 100)::bigint`.
- **Order history.** `loadOrders` makes 2 queries: the user's orders, then every item of those
  orders, with product, seller and key, in one `= ANY($1)` query. Items are attached to their
  order in Go. `WHERE user_id = $1` is the access check, and someone else's order id gives 404,
  not 403.

**Idempotency key (migration 0004)**
- `orders.idempotency_key text` (nullable, so the seeded orders need none) and
  `UNIQUE (user_id, idempotency_key)`. Postgres treats NULLs as distinct, so they don't clash.
- The client sends `Idempotency-Key` (required, 1–100 characters) and creates one per checkout
  attempt.
- **Same key twice at once:** the second `INSERT … ON CONFLICT` waits until the first transaction
  finishes.
  - If the first commits, the second gets no row and returns that order with **200**.
  - If the first rolled back (409), the second's insert succeeds and it tries the purchase again.
- Not done: comparing the body of a repeated request with the first one. A reused key with a
  different cart still returns the original order.

**Why one transaction.**
- **All or nothing.** An order writes 1 + 2N rows. A failure partway would otherwise leave keys
  claimed by a stuck pending order.
- **The lock lasts.** `FOR UPDATE` holds its lock only until the transaction ends. In autocommit
  mode it would be released before the `UPDATE` that claims the key.
- **A 409 leaves no trace.** The pending order is rolled back too.

**`SKIP LOCKED` vs plain `FOR UPDATE`.** Example: 2 unsold keys, 2 buyers.
- **Plain `FOR UPDATE`:** both pick key #1, and B waits.
  - When A commits, Postgres re-checks B's `WHERE` on that row (READ COMMITTED), drops it, and
    because of `LIMIT` returns 0 rows: a false "sold out" while key #2 was free.
  - It's still never a double sale, but buyers queue behind each other.
- **`SKIP LOCKED`:** B skips the locked row and takes key #2 immediately.
  - Cost: a key held by a transaction that later rolls back is skipped too, so on the very last
    key B may get a 409 that a retry would win.
- **On a single key both give one winner.** Plain `FOR UPDATE` makes the loser wait for the
  winner's commit; `SKIP LOCKED` answers it straight away.

**If the server crashes mid-checkout.**
- **Before `COMMIT`:** the connection drops, Postgres aborts the transaction and releases the
  locks, and nothing is written. If the client disconnects, `r.Context()` is cancelled, which
  rolls back too.
- **After `COMMIT`, before the response arrives:** the order is paid, but the client doesn't know.
  Retrying with the same `Idempotency-Key` returns that order instead of buying again. This is the
  case the key exists for.
- **Postgres itself crashing:** its write-ahead log makes a commit all-or-nothing.
- **With a real payment provider** the single transaction doesn't work, because a transaction
  can't be held open during an external API call. It would need:
  1. Commit `pending` with the keys reserved.
  2. Call the provider.
  3. A second transaction to set `paid`, or `failed` and release the keys.
  4. A cleanup job that releases keys from orders left `pending` too long.

**Tests**
- `auth_test.go` (no database):
  - `requireAuth` with valid, lower-case scheme, missing, wrong scheme, empty, garbage, expired,
    other-secret and `alg: none` tokens.
  - The CORS preflight on `/orders` gets 204, not 401.
  - Email, password and cart-line rules.
- `orders_test.go`, on the Neon test branch:
  - Each test creates its own seller, product, offer, keys and users, and deletes them afterwards.
  - Requests go over real HTTP (`httptest.NewServer(a.routes())`) with real JWTs, so the router
    and `requireAuth` are tested too.
  - Goroutines wait on one channel and are released together.

  | Test | Setup | Asserts |
  |---|---|---|
  | `TestCheckoutLastKeyConcurrent` | 1 key, 2 users check out at once | exactly one 201 and one 409; the winner's order is `paid`, total 999, holds the key; in the DB the key belongs to the winner's order; only 1 order exists (the loser's pending order was rolled back) |
  | `TestCheckoutIdempotencyKeyConcurrent` | 2 keys, 1 user sends the same key twice at once | one 201 + one 200 with the same order id; 1 key sold; a later retry → 200, same order |
  | `TestOrdersOwnUserOnly` | user A buys | A's `GET /orders/{id}` → 200; B's → 404; B's `GET /orders` → `{"orders":[]}` |

**Checked**
- `go test -count=20 -v -run 'Checkout|OrdersOwnUserOnly' .` → **all 3 DB tests passed 20/20**
  (234 s, because every request crosses to Neon in Frankfurt). Afterwards the branch has 0
  leftover test users, sellers or products.
- `go test ./...`, `gofmt -l` (clean), `go vet` and `go build` pass.
- Migration 0004 applied on production (`orders_user_idempotency_key` present) before the test
  branch was created, so the branch has it too.
- **Not run: `-race`.** It needs cgo and a C compiler, and this Windows machine has none. The
  tests' shared state is limited to one slot per goroutine, written before `wg.Wait()`.
- **Not done: a manual run of the new endpoints against production.** Register and checkout
  would write a user and sell a seeded key on the live data. `requests.http` has the calls.
- On 2026-12-10, psql couldn't reach Neon from the usual network: port 5432 was blocked, while
  443 worked. On a phone hotspot it works.

**Checked on Render** after `75924b1` deployed (about 1 minute after the push):
- With no token, `GET /me`, `GET /orders` and `GET /orders/1` all return
  `401 {"error":"unauthorized"}` with `WWW-Authenticate: Bearer`.
- A forged `alg: none` token on `/me` → 401.
- The `OPTIONS /orders` preflight from the Vercel origin → 204. It allows
  `Content-Type, Authorization, Idempotency-Key`, and the origin is
  `https://eneba-marketplace-hw.vercel.app`.
- `/health` → ok. The server started, so Render's `JWT_SECRET` is set and at least 32 bytes.
