-- Schema from docs/data-model.md. Run once on an empty database:
--   psql "$DATABASE_URL" -f migrations/0001_init.sql
-- Wrapped in a transaction so a failure leaves no half-created tables.

BEGIN;

CREATE TABLE users (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email         text        NOT NULL UNIQUE, -- app lowercases before insert
    password_hash text        NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- Text + CHECK instead of Postgres ENUM types: same protection against bad values,
-- and adding a platform later is a one-line constraint change.
CREATE TABLE products (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name            text        NOT NULL,
    description     text        NOT NULL,
    slug            text        NOT NULL UNIQUE,
    platform        text        NOT NULL CHECK (platform IN ('steam', 'xbox', 'psn', 'epic')),
    region          text        NOT NULL CHECK (region IN ('eu', 'us', 'global')),
    genre           text        NOT NULL,
    cover_image_url text,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sellers (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       text         NOT NULL UNIQUE,
    rating     numeric(2,1) NOT NULL CHECK (rating BETWEEN 0 AND 5),
    created_at timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE offers (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id       bigint        NOT NULL REFERENCES products (id),
    seller_id        bigint        NOT NULL REFERENCES sellers (id),
    price            numeric(10,2) NOT NULL CHECK (price > 0),
    compare_at_price numeric(10,2) CHECK (compare_at_price IS NULL OR compare_at_price > price),
    created_at       timestamptz   NOT NULL DEFAULT now(),
    UNIQUE (product_id, seller_id) -- one offer per seller per product; also indexes product_id lookups
);

CREATE TABLE orders (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      bigint        NOT NULL REFERENCES users (id),
    status       text          NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
    total_amount numeric(10,2) NOT NULL CHECK (total_amount >= 0),
    created_at   timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX orders_user_id_idx ON orders (user_id); -- order history

-- One row per key bought (no quantity column).
CREATE TABLE order_items (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id          bigint        NOT NULL REFERENCES orders (id),
    offer_id          bigint        NOT NULL REFERENCES offers (id),
    price_at_purchase numeric(10,2) NOT NULL CHECK (price_at_purchase > 0),
    created_at        timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX order_items_order_id_idx ON order_items (order_id);

-- order_item_id is the only place the item <-> key link is stored.
-- NULL = unsold. UNIQUE = an order item can never hold two keys.
CREATE TABLE product_keys (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    offer_id      bigint      NOT NULL REFERENCES offers (id),
    key_code      text        NOT NULL UNIQUE,
    order_item_id bigint      UNIQUE REFERENCES order_items (id),
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- Covers "count unsold keys for an offer" and "pick an unsold key to claim".
-- Partial: sold keys are never looked up this way, so they stay out of the index.
CREATE INDEX product_keys_unsold_idx ON product_keys (offer_id) WHERE order_item_id IS NULL;

CREATE TABLE banners (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    image_url       text        NOT NULL,
    title           text        NOT NULL,
    link_product_id bigint      REFERENCES products (id),
    sort_order      int         NOT NULL DEFAULT 0,
    active          boolean     NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now()
);

COMMIT;
