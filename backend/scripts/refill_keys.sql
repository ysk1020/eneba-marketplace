-- Refill stock for the demo: every offer with fewer than 5 unsold keys gets 10 new ones.
--
-- Offer 1 (Cyberpunk 2077 Steam, GameDrop) is left sold out on purpose: it's where
-- reviewers see sold-out handling (disabled row, "Best price" moving to the next
-- seller, the store card showing the next cheapest price).
--
-- Not a migration: run it by hand (e.g. in the Neon SQL editor) whenever testing or
-- reviewers have bought an offer low. Safe to run again: offers that already have
-- 5+ unsold keys are skipped, so a second run right after the first adds nothing.
--
-- One statement, so it is atomic on its own: either every new key is inserted or none.
-- Keys are random (md5 of a random UUID), in the seed's XXXXX-XXXXX-XXXXX format.
-- They are demo data, like the seed's keys; real keys would come from sellers.
-- key_code is UNIQUE, so an (extremely unlikely) duplicate fails the whole run
-- instead of inserting a bad key; just run it again.

WITH low_stock AS (
    SELECT o.id AS offer_id
    FROM offers o
    LEFT JOIN product_keys k ON k.offer_id = o.id AND k.order_item_id IS NULL
    WHERE o.id <> 1 -- the sold-out demo offer, see above
    GROUP BY o.id
    HAVING count(k.id) < 5
),
inserted AS (
    INSERT INTO product_keys (offer_id, key_code)
    SELECT l.offer_id,
           regexp_replace(upper(substr(md5(gen_random_uuid()::text), 1, 15)),
                          '^(.{5})(.{5})(.{5})$', '\1-\2-\3')
    FROM low_stock l
    CROSS JOIN generate_series(1, 10)
    RETURNING offer_id
)
SELECT count(DISTINCT offer_id) AS offers_refilled,
       count(*)                 AS keys_added
FROM inserted;
