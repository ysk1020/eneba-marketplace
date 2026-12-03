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
| `main.go` | working | Reads env vars, builds the middleware chain, starts the HTTP server |
| `routes.go` | working | Every route, plus `handleHealth` |
| `middleware.go` | working | `withCORS`, `withLogging` |
| `respond.go` | working | `writeJSON`, `writeError` |
| `.env.example` | done | Env vars with dummy values |
| `models.go` | placeholder | Phase 1–2: structs |
| `products.go` | placeholder | Phase 2, 6: catalog + product page |
| `homepage.go` | placeholder | Phase 2: homepage blocks |
| `auth.go` | placeholder | Phase 2: signup, login, JWT |
| `search.go` | placeholder | Phase 4: pg_trgm search |
| `orders.go` | placeholder | Phase 5: checkout + order history |
| `orders_test.go` | placeholder | Phase 5: concurrent checkout test |
| `migrations/` | empty | Phase 1: SQL schema |

### Endpoints

| Method | Path | Auth | Handler | Returns |
|---|---|---|---|---|
| GET | `/health` | no | `handleHealth` (routes.go) | `{"status":"ok"}` |

### How a request flows

```
browser
  → http.Server            main.go      (port from PORT, 5s header timeout)
  → withCORS               middleware.go (answers OPTIONS preflight itself, sets CORS headers)
  → withLogging            middleware.go (logs method, path, duration)
  → ServeMux               routes.go    (matches "METHOD /path")
  → handler                routes.go / feature file
  → writeJSON / writeError respond.go
```

CORS is the outer layer on purpose: the browser's OPTIONS preflight is answered before it
reaches the router, which would otherwise reply 405 because routes are registered as `GET`/`POST`.

### Env vars

| Name | Default | Used by | Since |
|---|---|---|---|
| `PORT` | `8080` | main.go (Render sets this itself) | Phase 0 |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | withCORS (set to the Vercel URL in production) | Phase 0 |
| `DATABASE_URL` | — | not used yet | Phase 1 |
| `JWT_SECRET` | — | not used yet | Phase 2 |

### Connections

| To | Status |
|---|---|
| Frontend (Vite dev server / Vercel) | CORS allows `FRONTEND_ORIGIN`; not yet called from the frontend |
| Postgres (local / Neon) | not connected yet (Phase 1, via pgx pool) |
| Render | not deployed yet |

### Dependencies

None outside the standard library yet. Planned: `jackc/pgx/v5` (Phase 1),
`golang.org/x/crypto/bcrypt` and `golang-jwt/jwt/v5` (Phase 2).

### How to run

```
cd backend
go run .
```
Then open http://localhost:8080/health.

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
