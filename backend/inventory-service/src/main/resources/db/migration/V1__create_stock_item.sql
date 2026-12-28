-- unaccent takes the accents off a text ("térmica" becomes "termica"), so that
-- the search finds a product however it is typed.
CREATE EXTENSION IF NOT EXISTS unaccent;

-- One row per product: what this service needs to know about it, copied from
-- the masterdata service, and how many units there are. The rules below hold
-- for every row, whoever writes it.
CREATE TABLE stock_item (
    -- The id the product has in the masterdata service, which owns it. That is
    -- another database, so there is no foreign key.
    product_id        uuid        NOT NULL,

    -- The copy. The SKU is not unique here: the masterdata service guarantees
    -- that, and the news of two products that traded SKUs come one at a time.
    sku               text        NOT NULL,
    name              text        NOT NULL,
    minimum_stock     integer     NOT NULL,
    active            boolean     NOT NULL,
    -- The version of the product the copy was made from: older news change
    -- nothing (RN24).
    product_version   bigint      NOT NULL,
    -- A product that was never used can be deleted for good (RN17). The row
    -- stays, out of every list, so that late news do not bring it back.
    deleted_at        timestamptz,

    -- Units in the warehouse, and those promised to orders (RN06, RN08).
    physical          integer     NOT NULL DEFAULT 0,
    reserved          integer     NOT NULL DEFAULT 0,
    -- Never written by anyone, so the three numbers cannot disagree.
    available         integer     GENERATED ALWAYS AS (physical - reserved) STORED,
    -- When the masterdata service confirmed that the product is in use, which
    -- comes before its first movement (RN17); empty while it has none.
    use_registered_at timestamptz,

    CONSTRAINT stock_item_pk PRIMARY KEY (product_id),
    CONSTRAINT stock_item_minimum_stock_not_negative CHECK (minimum_stock >= 0),
    CONSTRAINT stock_item_physical_in_range CHECK (physical BETWEEN 0 AND 1000000000),
    CONSTRAINT stock_item_reserved_not_negative CHECK (reserved >= 0),
    -- RN06: what is available is never below zero.
    CONSTRAINT stock_item_available_not_negative CHECK (reserved <= physical),
    -- RN17: no units before the use is registered, and what is in use stays.
    CONSTRAINT stock_item_units_only_in_use
        CHECK (use_registered_at IS NOT NULL OR (physical = 0 AND reserved = 0)),
    CONSTRAINT stock_item_in_use_not_deleted CHECK (use_registered_at IS NULL OR deleted_at IS NULL)
);

-- The list comes by SKU, 20 rows at a time.
CREATE INDEX stock_item_listed_by_sku ON stock_item (sku) WHERE deleted_at IS NULL;
