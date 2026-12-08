# AI Chat Log — Index

Full, verbatim transcripts (every prompt and response) are exported with Claude Code's `/export`
into [sessions/](sessions/). This file is only an index of those sessions.

Tool: Claude Code. Model: Claude Sonnet 5, switched to Claude Opus 5.5 partway through session 1.

| Date | Session file | What was done |
|---|---|---|
| 2026-12-03 → 2026-12-08 | _not exported yet_ | Read the assignment and summarized it. Recorded stack and deploy choices in [decision.md](decision.md). Added the Scope section (3 deep areas: search, checkout → key, multi-seller offers). Wrote [data-model.md](../data-model.md) and [plan.md](../plan.md). Went through Go backend basics and folder layout. Decided on one repo (monorepo) and a flat Go backend using only the standard library, no framework. Changed logging to `/export` + this index. |
| 2026-12-08 | _not exported yet_ (same session) | Phase 1. Stored the item ↔ key link once, on `product_keys`, and updated data-model.md. Wrote `0001_init.sql`, `0002_search.sql` (pg_trgm) and `seed.sql` (40 products, 4 sellers, offers, keys, banners, past paid orders). Connected Go to `DATABASE_URL` with a pgx pool; `/health` now pings the DB. Details in [backend-log.md](backend-log.md). |
| 2026-12-08 | _not exported yet_ (same session) | Added `products.description` with seeded descriptions. Removed the stray `c` line from `.gitignore`. Switched to one Neon database for dev and prod; wrote the step-by-step Neon setup in [backend-log.md](backend-log.md). |
| 2026-12-08 | _not exported yet_ (same session) | Connected the Neon project via the Neon CLI (`neon login`, `neon init --no-config`). Put the direct connection string in `backend/.env`. Fixed the `.env` loader's quote handling. `/health` reports the database ok. |
| 2026-12-08 | _not exported yet_ (same session) | Put placeholders back in `.env.example`. Checked that `.env.local` is git-ignored and that the Neon password was never committed. Ran both migrations and the seed on Neon, and verified counts, pg_trgm and best sellers. Wrote the password-reset steps. Details in [backend-log.md](backend-log.md). |
| 2026-12-08 | _not exported yet_ (same session) | Re-checked Neon after the `backend/.env` update. The schema and data were already in place, so nothing was re-run. Counts and the pg_trgm test confirmed. |
| 2026-12-08 | _not exported yet_ (same session) | Deploy prep. Added `frontend/vercel.json` (SPA rewrite) and made the health check show database status. Wrote the step-by-step Render + Vercel setup and an explanation of CORS errors in [backend-log.md](backend-log.md). Deploying itself is a manual step. |

Note: an earlier version of this file held a hand-written transcript of session 1, with turns 5–6
summarized rather than verbatim. The full version of those turns is in session 1's export in
[sessions/](sessions/).
