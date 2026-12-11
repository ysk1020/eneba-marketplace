-- Idempotency key for checkout. The client sends a fresh key per checkout attempt
-- (Idempotency-Key header); a retry with the same key returns the order that key
-- already created instead of buying again.
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/0004_order_idempotency.sql
--
-- Unique per user, not globally: two users can't collide by picking the same key.
-- Nullable: the seeded past orders have none, and Postgres treats NULLs as
-- distinct, so they don't conflict with each other.
-- The constraint is also what INSERT ... ON CONFLICT (user_id, idempotency_key) targets.

BEGIN;

ALTER TABLE orders ADD COLUMN idempotency_key text;

ALTER TABLE orders
    ADD CONSTRAINT orders_user_idempotency_key UNIQUE (user_id, idempotency_key);

COMMIT;
