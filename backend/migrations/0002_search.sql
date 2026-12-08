-- Typo-tolerant product search (Phase 4). Run after 0001_init.sql:
--   psql "$DATABASE_URL" -f migrations/0002_search.sql
--
-- pg_trgm splits text into 3-letter chunks ("cyb", "ybe", "ber", ...) and compares how many
-- chunks two strings share. "cyberpnk" still shares most chunks with "Cyberpunk 2077",
-- so it matches despite the typo.
--
-- The GIN index stores, for each chunk, which product names contain it, so similarity
-- (%) and ILIKE '%...%' searches don't have to read every row.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX products_name_trgm_idx ON products USING gin (name gin_trgm_ops);

COMMIT;
