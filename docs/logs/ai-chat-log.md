# AI Chat Log — Index

Full, verbatim transcripts (every prompt and response) are exported with Claude Code's `/export`
into [sessions/](sessions/). This file is only an index of those sessions.

Tool: Claude Code. Model: Claude Sonnet 5, switched to Claude Opus 5.5 partway through session 1.

| Date | Session file | What was done |
|---|---|---|
| 2026-12-03 → 2026-12-08 | [02-db-and-deploy.md](sessions/02-db-and-deploy.md) | Read the assignment and summarized it. Recorded stack and deploy choices in [decision.md](decision.md). Added the Scope section (3 deep areas: search, checkout → key, multi-seller offers). Wrote [data-model.md](../data-model.md) and [plan.md](../plan.md). Went through Go backend basics and folder layout. Decided on one repo (monorepo) and a flat Go backend using only the standard library, no framework. Changed logging to `/export` + this index. |
| 2026-12-08 | [02-db-and-deploy.md](sessions/02-db-and-deploy.md) | Phase 1. Stored the item ↔ key link once, on `product_keys`, and updated data-model.md. Wrote `0001_init.sql`, `0002_search.sql` (pg_trgm) and `seed.sql` (40 products, 4 sellers, offers, keys, banners, past paid orders). Connected Go to `DATABASE_URL` with a pgx pool; `/health` now pings the DB. Details in [backend-log.md](backend-log.md). |
| 2026-12-08 | [02-db-and-deploy.md](sessions/02-db-and-deploy.md) | Added `products.description` with seeded descriptions. Removed the stray `c` line from `.gitignore`. Switched to one Neon database for dev and prod; wrote the step-by-step Neon setup in [backend-log.md](backend-log.md). |
| 2026-12-08 | [02-db-and-deploy.md](sessions/02-db-and-deploy.md) | Connected the Neon project via the Neon CLI (`neon login`, `neon init --no-config`). Put the direct connection string in `backend/.env`. Fixed the `.env` loader's quote handling. `/health` reports the database ok. |
| 2026-12-08 | [02-db-and-deploy.md](sessions/02-db-and-deploy.md) | Put placeholders back in `.env.example`. Checked that `.env.local` is git-ignored and that the Neon password was never committed. Ran both migrations and the seed on Neon, and verified counts, pg_trgm and best sellers. Wrote the password-reset steps. Details in [backend-log.md](backend-log.md). |
| 2026-12-08 | [02-db-and-deploy.md](sessions/02-db-and-deploy.md) | Re-checked Neon after the `backend/.env` update. The schema and data were already in place, so nothing was re-run. Counts and the pg_trgm test confirmed. |
| 2026-12-08 | [02-db-and-deploy.md](sessions/02-db-and-deploy.md) | Deploy prep. Added `frontend/vercel.json` (SPA rewrite) and made the health check show database status. Wrote the step-by-step Render + Vercel setup and an explanation of CORS errors in [backend-log.md](backend-log.md). Deploying itself is a manual step. Fixed the first Render build failure (Root Directory not set). |
| 2026-12-09 | _not exported yet_ | Phase 2: proposed and agreed the `GET /products` design (optional filters with placeholders, cheapest in-stock offer via `LEFT JOIN LATERAL`, whitelisted sort, offset pagination, cents in JSON). Implemented it in `products.go` and `models.go`, added `requests.http`, and ran every request against Neon. Moved the session export into `sessions/`. Details in [backend-log.md](backend-log.md). |
| 2026-12-09 | _not exported yet_ | Proposed and agreed `GET /products/{slug}` (two queries, sold-out offers last, exact `keys_left`, cents). Implemented, tested against Neon, committed and pushed. Then proposed the search deep dive (pg_trgm), waiting for approval. Details in [backend-log.md](backend-log.md). |
| 2026-12-09 | _not exported yet_ | Search deep dive: measured trigram scores on Neon and kept the default 0.6 `word_similarity` threshold. Added `search_aliases` (migration 0003 + seed) for abbreviations like gta and cod. `q` now matches ILIKE or `<%` on the name or aliases, with a `relevance` sort and a 2-character minimum. Tested the five words, typos and `of war`, then committed and pushed. Then proposed the homepage blocks. Details in [backend-log.md](backend-log.md). |
| 2026-12-09 | _not exported yet_ | `GET /homepage`: one builder per block (banners, best sellers, deals), run one after another with failure isolation. Unit tests use fake builders. Parallel loading is noted as a next step. Store cards gained `discount_percent`. Tested on Neon, committed and pushed. Wrote the endpoint and JSON summary for the frontend session and saved it as [docs/api.md](../api.md). |

Notes:
- [02-db-and-deploy.md](sessions/02-db-and-deploy.md) is one export covering the conversation from
  its first message up to the Render Root Directory fix. It contains no Neon password.
- An earlier version of this file held a hand-written transcript of session 1, with turns 5–6
  summarized rather than verbatim. The full version of those turns is in
  [02-db-and-deploy.md](sessions/02-db-and-deploy.md).
