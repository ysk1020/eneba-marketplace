-- Demo data. Run after all migrations:
--   psql "$DATABASE_URL" -f seed/seed.sql
--
-- WARNING: starts by emptying every table (users and orders included) so it can be re-run.
-- Fine for local dev and the demo DB; never run it against data you want to keep.

BEGIN;

TRUNCATE banners, product_keys, order_items, orders, offers, sellers, products, users
    RESTART IDENTITY CASCADE;

-- ---------------------------------------------------------------------------
-- Products: 40 SKUs. The same game on two platforms is two products, because a
-- Steam key and an Xbox key are different things to buy (see data-model.md).
-- base_price only exists here, to derive realistic offer prices below.
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE seed_products (
    name       text,
    platform   text,
    region     text,
    genre      text,
    base_price numeric(10,2)
) ON COMMIT DROP;

INSERT INTO seed_products (name, platform, region, genre, base_price) VALUES
    ('Cyberpunk 2077',                    'steam', 'global', 'RPG',        29.99),
    ('Cyberpunk 2077',                    'xbox',  'eu',     'RPG',        32.99),
    ('Cyberpunk 2077',                    'psn',   'eu',     'RPG',        34.99),
    ('Elden Ring',                        'steam', 'global', 'RPG',        39.99),
    ('Elden Ring',                        'psn',   'eu',     'RPG',        44.99),
    ('Baldur''s Gate 3',                  'steam', 'global', 'RPG',        44.99),
    ('The Witcher 3: Wild Hunt',          'steam', 'global', 'RPG',         9.99),
    ('The Witcher 3: Wild Hunt',          'xbox',  'global', 'RPG',        11.49),
    ('Red Dead Redemption 2',             'steam', 'global', 'Action',     19.99),
    ('Red Dead Redemption 2',             'xbox',  'eu',     'Action',     22.99),
    ('Grand Theft Auto V',                'steam', 'global', 'Action',     14.99),
    ('Grand Theft Auto V',                'psn',   'eu',     'Action',     17.99),
    ('Hogwarts Legacy',                   'steam', 'eu',     'Adventure',  27.99),
    ('Hogwarts Legacy',                   'psn',   'eu',     'Adventure',  31.99),
    ('Starfield',                         'xbox',  'global', 'RPG',        39.99),
    ('Starfield',                         'steam', 'global', 'RPG',        37.99),
    ('Forza Horizon 5',                   'xbox',  'global', 'Racing',     29.99),
    ('Halo Infinite',                     'xbox',  'global', 'Shooter',    19.99),
    ('God of War Ragnarok',               'psn',   'eu',     'Action',     39.99),
    ('God of War',                        'steam', 'global', 'Action',     19.99),
    ('Marvel''s Spider-Man 2',            'psn',   'eu',     'Action',     49.99),
    ('Ghost of Tsushima',                 'steam', 'global', 'Action',     39.99),
    ('The Last of Us Part I',             'steam', 'global', 'Action',     34.99),
    ('Horizon Forbidden West',            'psn',   'eu',     'Adventure',  29.99),
    ('Alan Wake 2',                       'epic',  'global', 'Horror',     34.99),
    ('Control',                           'epic',  'global', 'Action',      7.99),
    ('Death Stranding Director''s Cut',   'epic',  'global', 'Adventure',  14.99),
    ('Hades',                             'epic',  'global', 'Roguelike',   9.99),
    ('Resident Evil 4',                   'steam', 'global', 'Horror',     24.99),
    ('Resident Evil 4',                   'psn',   'eu',     'Horror',     27.99),
    ('Hollow Knight',                     'steam', 'global', 'Platformer',  7.49),
    ('Stardew Valley',                    'steam', 'global', 'Simulation',  6.99),
    ('Minecraft: Java & Bedrock Edition', 'xbox',  'global', 'Sandbox',    19.99),
    ('Sea of Thieves',                    'xbox',  'global', 'Adventure',  24.99),
    ('Call of Duty: Modern Warfare III',  'steam', 'global', 'Shooter',    49.99),
    ('Call of Duty: Modern Warfare III',  'xbox',  'eu',     'Shooter',    54.99),
    ('EA Sports FC 25',                   'psn',   'eu',     'Sports',     34.99),
    ('EA Sports FC 25',                   'steam', 'global', 'Sports',     29.99),
    ('It Takes Two',                      'steam', 'global', 'Adventure',  11.99),
    ('Diablo IV',                         'xbox',  'eu',     'RPG',        34.99);

-- slug = name lowercased, apostrophes dropped, other non-alphanumerics -> '-', then platform and region.
-- e.g. "Baldur's Gate 3" on steam/global -> "baldurs-gate-3-steam-global"
ALTER TABLE seed_products ADD COLUMN slug text;
UPDATE seed_products
SET slug = trim(both '-' from regexp_replace(lower(replace(name, '''', '')), '[^a-z0-9]+', '-', 'g'))
           || '-' || platform || '-' || region;

-- One description per game, shared by every platform version of it.
CREATE TEMP TABLE seed_descriptions (
    name        text PRIMARY KEY,
    description text
) ON COMMIT DROP;

INSERT INTO seed_descriptions (name, description) VALUES
    ('Cyberpunk 2077',                    'An open-world action RPG set in Night City, a megalopolis obsessed with power and body modification. Play as V, a mercenary chasing a one-of-a-kind implant that holds the key to immortality.'),
    ('Elden Ring',                        'A vast dark-fantasy action RPG. Explore the open Lands Between, face punishing bosses and shape your Tarnished into the build you want.'),
    ('Baldur''s Gate 3',                  'A party-based RPG set in the world of Dungeons & Dragons. Gather companions, make choices that reshape the story and fight in deep turn-based combat.'),
    ('The Witcher 3: Wild Hunt',          'Monster hunter Geralt of Rivia searches for his adopted daughter across a war-torn open world, with a sprawling main story and dozens of memorable side quests.'),
    ('Red Dead Redemption 2',             'Outlaw Arthur Morgan and the Van der Linde gang are on the run across a vast, living American frontier as the Wild West era comes to an end.'),
    ('Grand Theft Auto V',                'Three very different criminals pull off daring heists across the sprawling city of Los Santos and the countryside around it.'),
    ('Hogwarts Legacy',                   'An open-world action RPG set in the 1800s wizarding world. Attend Hogwarts as a fifth-year student, learn spells, brew potions and uncover a hidden secret.'),
    ('Starfield',                         'A space RPG. Build your own ship, explore hundreds of planets and join Constellation, the last group of explorers searching for rare artifacts.'),
    ('Forza Horizon 5',                   'Open-world racing across the varied landscapes of Mexico, with hundreds of real-world cars, seasonal events and online play.'),
    ('Halo Infinite',                     'Master Chief returns to fight the Banished across the open world of Zeta Halo in this campaign, the next chapter of the Halo saga.'),
    ('God of War Ragnarok',               'Kratos and Atreus journey across the Nine Realms as Fimbulwinter ends and the prophesied battle of Ragnarok draws near.'),
    ('God of War',                        'Kratos, now living among the Norse gods, must teach his son Atreus to survive on a dangerous journey to scatter his wife''s ashes.'),
    ('Marvel''s Spider-Man 2',            'Swing through an expanded New York as both Peter Parker and Miles Morales, facing Kraven the Hunter and the alien symbiote Venom.'),
    ('Ghost of Tsushima',                 'A samurai adventure set during the 1274 Mongol invasion of Japan. Jin Sakai must break with tradition to free his island home.'),
    ('The Last of Us Part I',             'A rebuilt version of the original game. Joel and Ellie cross a post-pandemic United States on a brutal, emotional journey of survival.'),
    ('Horizon Forbidden West',            'Aloy heads into a dangerous frontier in the far west to find the source of a mysterious blight, facing giant machines and new tribes.'),
    ('Alan Wake 2',                       'A survival-horror thriller. FBI agent Saga Anderson and writer Alan Wake are pulled into a nightmare where a dark story is rewriting reality.'),
    ('Control',                           'Jesse Faden becomes director of a secret government agency whose shifting headquarters has been overrun by a paranormal threat, and fights it with supernatural powers.'),
    ('Death Stranding Director''s Cut',   'Sam Porter Bridges reconnects a shattered America by delivering cargo across hostile land. The Director''s Cut adds new missions, gear and combat options.'),
    ('Hades',                             'A rogue-like dungeon crawler. As Zagreus, son of Hades, fight your way out of the Underworld with help from the gods of Olympus.'),
    ('Resident Evil 4',                   'A remake of the survival-horror classic. Agent Leon S. Kennedy is sent to a remote European village to rescue the president''s kidnapped daughter.'),
    ('Hollow Knight',                     'A hand-drawn action adventure through Hallownest, a vast ruined kingdom of insects, full of hidden paths and tough bosses.'),
    ('Stardew Valley',                    'Inherit your grandfather''s old farm and build a new life: grow crops, raise animals, fish, mine and get to know the people of Pelican Town.'),
    ('Minecraft: Java & Bedrock Edition', 'Build, explore and survive in endless blocky worlds. Includes both the Java and Bedrock editions for PC.'),
    ('Sea of Thieves',                    'A shared-world pirate adventure. Sail with your crew, hunt for treasure, fight skeletons and battle other players on the open sea.'),
    ('Call of Duty: Modern Warfare III',  'A first-person shooter continuing the Modern Warfare story, with a campaign against Makarov, multiplayer and an open-world Zombies mode.'),
    ('EA Sports FC 25',                   'Club football with real teams, players and leagues. Build a squad in Ultimate Team, manage a club in Career Mode or play 5v5 Rush.'),
    ('It Takes Two',                      'A co-op-only adventure for two players. Cody and May, turned into dolls, must work together to find a way home and fix their relationship.'),
    ('Diablo IV',                         'An action RPG of demon slaying across the dark open world of Sanctuary, with five classes to master and loot to chase.');

-- LEFT JOIN + NOT NULL on products.description: a game missing from the list above
-- makes the insert fail instead of silently skipping that product.
INSERT INTO products (name, description, slug, platform, region, genre, cover_image_url)
SELECT sp.name, d.description, sp.slug, sp.platform, sp.region, sp.genre,
       'https://placehold.co/600x800/2b1a4f/ffffff?text=' || replace(sp.slug, '-', '+')
FROM seed_products sp
LEFT JOIN seed_descriptions d ON d.name = sp.name;

-- Search aliases: shorthand buyers type that trigrams can't link to the full name.
-- Matched by name, so every platform version of a game gets the same aliases.
UPDATE products p
SET search_aliases = a.aliases
FROM (VALUES
    ('Grand Theft Auto V',               'gta gta5 gtav'),
    ('Red Dead Redemption 2',            'rdr rdr2'),
    ('Call of Duty: Modern Warfare III', 'cod mw3 mwiii'),
    ('The Last of Us Part I',            'tlou tlou1'),
    ('Baldur''s Gate 3',                 'bg3'),
    ('The Witcher 3: Wild Hunt',         'tw3 witcher3'),
    ('Cyberpunk 2077',                   'cp2077'),
    ('God of War',                       'gow'),
    ('God of War Ragnarok',              'gow gowr'),
    ('EA Sports FC 25',                  'fifa fifa25 fc25'),
    ('Forza Horizon 5',                  'fh5'),
    ('Resident Evil 4',                  're4'),
    ('Diablo IV',                        'diablo4 d4'),
    ('Marvel''s Spider-Man 2',           'spiderman2 spidey'),
    ('Hogwarts Legacy',                  'harry potter')
) AS a(name, aliases)
WHERE p.name = a.name;

-- ---------------------------------------------------------------------------
-- Sellers (fictional).
-- ---------------------------------------------------------------------------

INSERT INTO sellers (name, rating) VALUES
    ('KeyVault',   4.9),
    ('PixelTrade', 4.7),
    ('GameDrop',   4.5),
    ('NordicKeys', 4.2);

-- ---------------------------------------------------------------------------
-- Offers: 2-4 per product, by rule rather than by hand.
--   * how many: 2 + (product id % 3)  -> 2, 3 or 4
--   * which sellers: all 4 ranked by (seller id + product id) % 4, take the first N,
--     so a different seller is cheapest on different products
--   * price: base price +6% per rank, plus a small per-seller offset so prices aren't
--     perfectly even steps
--   * deals: every 4th product's cheapest offer gets compare_at_price = base x 1.6
--     (shown as about 38% off on the homepage "Deals" block)
-- ---------------------------------------------------------------------------

INSERT INTO offers (product_id, seller_id, price, compare_at_price)
SELECT p.id,
       r.seller_id,
       round(sp.base_price * (1 + 0.06 * (r.rank - 1)) + (r.seller_id % 3) * 0.25, 2),
       CASE WHEN p.id % 4 = 0 AND r.rank = 1 THEN round(sp.base_price * 1.6, 2) END
FROM products p
JOIN seed_products sp ON sp.slug = p.slug
CROSS JOIN LATERAL (
    SELECT s.id AS seller_id,
           row_number() OVER (ORDER BY (s.id + p.id) % 4) AS rank
    FROM sellers s
) r
WHERE r.rank <= 2 + p.id % 3;

-- ---------------------------------------------------------------------------
-- Keys: 5 per offer, format XXXXX-XXXXX-XXXXX.
-- Derived from md5(offer id, n), so they are predictable: demo data only.
-- Real keys would be imported from sellers, never generated by us.
-- ---------------------------------------------------------------------------

INSERT INTO product_keys (offer_id, key_code)
SELECT o.id,
       upper(substr(x.h, 1, 5) || '-' || substr(x.h, 6, 5) || '-' || substr(x.h, 11, 5))
FROM offers o
CROSS JOIN generate_series(1, 5) AS n
CROSS JOIN LATERAL (SELECT md5(o.id || '-' || n) AS h) x;

-- ---------------------------------------------------------------------------
-- Banners: editorial picks, so listed explicitly.
-- ---------------------------------------------------------------------------

INSERT INTO banners (image_url, title, link_product_id, sort_order)
SELECT 'https://placehold.co/1200x400/2b1a4f/ffffff?text=' || replace(b.title, ' ', '+'),
       b.title,
       (SELECT id FROM products WHERE slug = b.slug),
       b.sort_order
FROM (VALUES
    ('Night City awaits',          'cyberpunk-2077-steam-global',   1),
    ('Rise, Tarnished',            'elden-ring-steam-global',       2),
    ('Gather your party',          'baldurs-gate-3-steam-global',   3)
) AS b(title, slug, sort_order);

-- ---------------------------------------------------------------------------
-- Past buyers and paid orders, so "Best sellers" has real data to compute from.
-- Seed buyers can't log in: '!seed' is not a valid bcrypt hash, so no password matches it.
-- ---------------------------------------------------------------------------

INSERT INTO users (email, password_hash) VALUES
    ('buyer1@example.com', '!seed'),
    ('buyer2@example.com', '!seed'),
    ('buyer3@example.com', '!seed');

-- Each line is one paid order of `qty` keys. Every key goes through the same steps
-- checkout will use: pick the cheapest offer that still has an unsold key, insert an
-- order item at that price, claim one key for it. STRICT makes the script fail loudly
-- if a slug is wrong or a product runs out of keys, instead of silently skipping.
-- Resulting units sold: Cyberpunk (steam) 5, Elden Ring 3, Baldur's Gate 3 3,
-- GTA V 2, Hogwarts Legacy 2, Forza Horizon 5 1, Stardew Valley 1.
DO $$
DECLARE
    p       record;
    v_user  bigint;
    v_order bigint;
    v_offer bigint;
    v_price numeric(10,2);
    v_item  bigint;
    v_at    timestamptz;
BEGIN
    FOR p IN
        SELECT * FROM (VALUES
            ('buyer1@example.com', 'cyberpunk-2077-steam-global',       2, 30),
            ('buyer1@example.com', 'elden-ring-steam-global',           1, 25),
            ('buyer1@example.com', 'baldurs-gate-3-steam-global',       1, 12),
            ('buyer2@example.com', 'cyberpunk-2077-steam-global',       2, 20),
            ('buyer2@example.com', 'grand-theft-auto-v-steam-global',   1, 18),
            ('buyer2@example.com', 'hogwarts-legacy-steam-eu',          2,  9),
            ('buyer2@example.com', 'forza-horizon-5-xbox-global',       1,  5),
            ('buyer3@example.com', 'cyberpunk-2077-steam-global',       1, 14),
            ('buyer3@example.com', 'elden-ring-steam-global',           2,  8),
            ('buyer3@example.com', 'baldurs-gate-3-steam-global',       2,  3),
            ('buyer3@example.com', 'stardew-valley-steam-global',       1,  2),
            ('buyer3@example.com', 'grand-theft-auto-v-steam-global',   1,  1)
        ) AS t(email, slug, qty, days_ago)
    LOOP
        v_at := now() - make_interval(days => p.days_ago);

        SELECT id INTO STRICT v_user FROM users WHERE email = p.email;

        INSERT INTO orders (user_id, status, total_amount, created_at)
        VALUES (v_user, 'paid', 0, v_at)
        RETURNING id INTO v_order;

        FOR i IN 1..p.qty LOOP
            SELECT o.id, o.price INTO STRICT v_offer, v_price
            FROM offers o
            JOIN products pr ON pr.id = o.product_id
            WHERE pr.slug = p.slug
              AND EXISTS (SELECT 1 FROM product_keys k
                          WHERE k.offer_id = o.id AND k.order_item_id IS NULL)
            ORDER BY o.price, o.id
            LIMIT 1;

            INSERT INTO order_items (order_id, offer_id, price_at_purchase, created_at)
            VALUES (v_order, v_offer, v_price, v_at)
            RETURNING id INTO v_item;

            UPDATE product_keys
            SET order_item_id = v_item
            WHERE id = (SELECT id FROM product_keys
                        WHERE offer_id = v_offer AND order_item_id IS NULL
                        ORDER BY id
                        LIMIT 1);
        END LOOP;

        UPDATE orders
        SET total_amount = (SELECT sum(price_at_purchase) FROM order_items WHERE order_id = v_order)
        WHERE id = v_order;
    END LOOP;
END $$;

COMMIT;
