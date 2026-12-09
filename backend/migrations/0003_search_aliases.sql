-- Shorthand buyers type that trigrams can't link to the full name ("gta" shares almost no
-- 3-letter pieces with "Grand Theft Auto V"). Run after 0002_search.sql:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/0003_search_aliases.sql
--
-- Space-separated words, e.g. 'gta gta5 gtav'. Searched with the same ILIKE + word_similarity
-- rule as the name. NOT NULL DEFAULT '' so products without aliases need no NULL handling.
-- The values are filled in by seed/seed.sql.

BEGIN;

ALTER TABLE products ADD COLUMN search_aliases text NOT NULL DEFAULT '';

CREATE INDEX products_search_aliases_trgm_idx ON products USING gin (search_aliases gin_trgm_ops);

COMMIT;
