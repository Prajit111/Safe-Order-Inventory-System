-- V1__init_schema.sql
-- Transaction-Safe Order & Inventory Schema (PostgreSQL 16)

CREATE TABLE products (
    id          UUID PRIMARY KEY,
    sku         VARCHAR(64)  NOT NULL,
    name        VARCHAR(160) NOT NULL,
    category    VARCHAR(80)  NOT NULL,
    price_cents BIGINT       NOT NULL,
    active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_products_sku UNIQUE (sku),
    CONSTRAINT chk_products_price_positive CHECK (price_cents > 0)
);

CREATE TABLE inventory (
    product_id        UUID        PRIMARY KEY,
    available_qty     INTEGER     NOT NULL,
    reserved_qty      INTEGER     NOT NULL DEFAULT 0,
    reorder_threshold INTEGER     NOT NULL DEFAULT 5,
    version           BIGINT      NOT NULL DEFAULT 0,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_inventory_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
    CONSTRAINT chk_inventory_available_non_neg CHECK (available_qty >= 0),
    CONSTRAINT chk_inventory_reserved_non_neg CHECK (reserved_qty >= 0),
    CONSTRAINT chk_inventory_threshold_non_neg CHECK (reorder_threshold >= 0)
);

CREATE TABLE orders (
    id              UUID         PRIMARY KEY,
    customer_email  VARCHAR(254) NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    request_hash    VARCHAR(128) NOT NULL,
    status          VARCHAR(24)  NOT NULL,
    locking_mode    VARCHAR(32)  NOT NULL,
    total_cents     BIGINT       NOT NULL,
    failure_reason  VARCHAR(280) NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_orders_idempotency_key UNIQUE (idempotency_key),
    CONSTRAINT chk_orders_status CHECK (status IN ('PENDING', 'CONFIRMED', 'FAILED', 'CANCELLED')),
    CONSTRAINT chk_orders_locking_mode CHECK (locking_mode IN ('OPTIMISTIC', 'PESSIMISTIC_FOR_UPDATE')),
    CONSTRAINT chk_orders_total_non_neg CHECK (total_cents >= 0)
);

CREATE TABLE order_items (
    id               UUID    PRIMARY KEY,
    order_id         UUID    NOT NULL,
    product_id       UUID    NOT NULL,
    quantity         INTEGER NOT NULL,
    unit_price_cents BIGINT  NOT NULL,
    line_total_cents BIGINT  NOT NULL,
    CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
    CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products (id),
    CONSTRAINT uq_order_items_order_product UNIQUE (order_id, product_id),
    CONSTRAINT chk_order_items_qty_positive CHECK (quantity > 0),
    CONSTRAINT chk_order_items_unit_price CHECK (unit_price_cents > 0),
    CONSTRAINT chk_order_items_line_total CHECK (line_total_cents = quantity * unit_price_cents)
);

CREATE TABLE payments (
    id           UUID         PRIMARY KEY,
    order_id     UUID         NOT NULL,
    amount_cents BIGINT       NOT NULL,
    status       VARCHAR(24)  NOT NULL,
    provider_ref VARCHAR(128) NOT NULL,
    failure_code VARCHAR(80)  NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
    CONSTRAINT uq_payments_order UNIQUE (order_id),
    CONSTRAINT chk_payments_amount_non_neg CHECK (amount_cents >= 0),
    CONSTRAINT chk_payments_status CHECK (status IN ('AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED'))
);

-- Indexes for transactional lookup & reporting queries
CREATE INDEX idx_inventory_low_stock ON inventory (available_qty, reorder_threshold)
    WHERE available_qty <= reorder_threshold;

CREATE INDEX idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX idx_orders_customer_email ON orders (customer_email, created_at DESC);
CREATE INDEX idx_order_items_order_id ON order_items (order_id);
CREATE INDEX idx_order_items_product_id ON order_items (product_id);
CREATE INDEX idx_payments_status_created ON payments (status, created_at DESC);
