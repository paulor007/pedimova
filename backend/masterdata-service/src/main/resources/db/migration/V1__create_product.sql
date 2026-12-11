-- The catalog of products. The rules below hold for every row, whoever
-- writes it: the API, a script or a person at the console. Rules that depend
-- on the situation, such as who may change a price, stay in the service.
CREATE TABLE product (
    -- Time-ordered UUID (version 7): new ids go to the end of the index,
    -- which keeps it compact. The database fills it in when an insert does not.
    id            uuid        DEFAULT uuidv7(),
    sku           text        NOT NULL,
    name          text        NOT NULL,
    description   text        NOT NULL,
    category      text        NOT NULL,
    -- Money in whole cents, never in floating point: 189.90 is 18990.
    price_cents   bigint      NOT NULL,
    minimum_stock integer     NOT NULL,
    -- Products are deactivated, never deleted: old orders still point to them.
    active        boolean     NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    -- Goes up with every change, so that two people editing the same
    -- product at once cannot overwrite each other without noticing.
    version       bigint      NOT NULL DEFAULT 0,

    -- Named constraints: the name appears in the error, and the service
    -- will turn each one into a message a person understands.
    CONSTRAINT product_pk PRIMARY KEY (id),
    CONSTRAINT product_sku_unique UNIQUE (sku),
    CONSTRAINT product_sku_not_blank CHECK (btrim(sku) <> ''),
    CONSTRAINT product_name_not_blank CHECK (btrim(name) <> ''),
    CONSTRAINT product_category_valid
        CHECK (category IN ('KITCHEN', 'OFFICE', 'CLEANING', 'APPLIANCES')),
    CONSTRAINT product_price_not_negative CHECK (price_cents >= 0),
    CONSTRAINT product_minimum_stock_not_negative CHECK (minimum_stock >= 0),
    CONSTRAINT product_updated_after_created CHECK (updated_at >= created_at)
);
