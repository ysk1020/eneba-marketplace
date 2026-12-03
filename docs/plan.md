# Development Plan & Methodology

Scope reasoning lives in [logs/decision.md](logs/decision.md); table definitions in [data-model.md](data-model.md).
This file covers build order and how the work gets done.

## Build order

Thin vertical slices, simple areas first, deploy early — not "all backend, then all frontend."
Each phase ends with something clickable on a real deployed URL, so deployment risk is retired on
day one instead of day seven.

| Phase | Work | Ends with |
|---|---|---|
| 0 — Skeleton | Go module + router skeleton, Vite+TS scaffold, Postgres schema via plain `.sql` migrations, empty `/health` route deployed to Render + Vercel + Neon wired together | A live URL proving the deploy pipeline works, before any real feature exists |
| 1 — Schema + seed | Create all tables from data-model.md, seed script with a realistic catalog (products, sellers, offers, keys, a few fake historical paid orders for best-sellers) | A populated local + Neon DB |
| 2 — Simple backend reads | Auth (signup/login/JWT), `GET /products`, `GET /homepage` | Endpoints the frontend can render against |
| 3 — Eneba styling baseline + shell | Design tokens (color/type/spacing) from the eneba.com reference, shared header/nav/search bar/footer, routing skeleton | Every later screen inherits correct look for free instead of being restyled at the end |
| 4 — Deep dive: Search | pg_trgm migration, ranked search endpoint, debounced input wired into both navbar and Store filters | Typo-tolerant search live in two places from one engine |
| 5 — Deep dive: Checkout → key | Client-side cart, checkout endpoint (transaction: re-validate price, claim a `product_keys` row, create order + items, simulate payment, flip status to paid), order confirmation + order history pages | A buyer can go cart → key, with the DB guaranteeing no double-sold key |
| 6 — Deep dive: Product page / offers | Multi-seller offer list, sort by price, disabled state when an offer is out of keys | The "compare and choose" moment actually works |
| 7 — Polish + hardening | Re-pass every screen against the Eneba reference, empty/loading/error states, basic responsiveness | Consistent look, no dead-end screens |
| 8 — Finalize + ship | Final deploy smoke test of the full journey in production, README with setup/run instructions, close out decision.md and ai-chat-log.md | Submission-ready |

## Methodology

- **Decisions before code.** Stack, scope, and schema are discussed with the AI agent and logged to
  [logs/decision.md](logs/decision.md) with the reasoning, before any code is written — so scope is
  justified in writing, not reverse-engineered from the code afterward.
- **Full transcript kept.** Every session is appended to [logs/ai-chat-log.md](logs/ai-chat-log.md)
  at natural checkpoints, not reconstructed once at the end.
- **Vertical slices, not layers.** Each phase above produces a working DB → API → UI slice, so there's
  always a demoable state rather than "backend done, frontend not started."
  Simple areas (homepage, auth, store) are built first to get an end-to-end skeleton working, then
  the three deep-dive areas are layered in one at a time.
- **Small, explainable commits.** One commit per vertical slice, small enough to walk through line by
  line — ties directly to the assignment's "you must be able to explain your code."
  Preferred style: `type: short description, lowercase, no period — why, not just what, if non-obvious`.
  Not amended/force-pushed once shared.
- **Manual testing per phase.** Each phase is clicked through in a real browser after being built, not
  just trusted because it compiles.
- **Deploy early, deploy often.** The deploy pipeline (Render + Vercel + Neon) is stood up in Phase 0
  and redeployed after each phase, so the last day isn't a deployment fire drill.

## Definition of done, per deep-dive area

- **Search:** typo ("cyberpnk") and partial ("cyber") queries return the right product, from both the
  navbar and the Store page, using the same backend endpoint.
- **Checkout → key:** two concurrent checkouts against the last remaining key for an offer — exactly
  one succeeds, the other sees "out of stock," never a duplicate key.
- **Product page / offers:** a product with 2+ seller offers at different prices, sorted cheapest first,
  each independently purchasable.
