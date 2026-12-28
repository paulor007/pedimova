-- The history of the stock (RF10): one row for each change of a balance. Rows
-- are added and never changed.
CREATE TABLE stock_movement (
    id              uuid        NOT NULL,
    -- The order they were recorded in, which settles two at the same instant.
    position        bigint      GENERATED ALWAYS AS IDENTITY,
    product_id      uuid        NOT NULL,
    -- What moved the units. The movements of an order come with the orders.
    kind            text        NOT NULL,
    adjustment_type text        NOT NULL,
    direction       text        NOT NULL,
    -- Units moved, always more than zero: the direction says which way.
    quantity        integer     NOT NULL,
    -- What was available right after this movement, kept as history (T11).
    available_after integer     NOT NULL,
    reason          text        NOT NULL,
    -- Who made it: the subject of the access token, which never changes, and the
    -- name the person had then.
    account_id      text        NOT NULL,
    account_name    text        NOT NULL,
    -- Made by the client for each adjustment, and the same when it asks again.
    idempotency_key uuid        NOT NULL,
    -- The moment of the write, not of the start of the transaction, which may
    -- have waited for another one.
    occurred_at     timestamptz NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT stock_movement_pk PRIMARY KEY (id),
    CONSTRAINT stock_movement_product_fk FOREIGN KEY (product_id) REFERENCES stock_item (product_id),
    CONSTRAINT stock_movement_idempotency_key_unique UNIQUE (idempotency_key),
    CONSTRAINT stock_movement_kind_valid CHECK (kind IN ('ADJUSTMENT')),
    -- RF09: an entry comes in, a loss goes out, and a count may find either.
    CONSTRAINT stock_movement_adjustment_valid CHECK (
        (adjustment_type = 'ENTRY' AND direction = 'IN')
        OR (adjustment_type = 'LOSS' AND direction = 'OUT')
        OR (adjustment_type = 'COUNT_CORRECTION' AND direction IN ('IN', 'OUT'))
    ),
    CONSTRAINT stock_movement_quantity_in_range CHECK (quantity BETWEEN 1 AND 1000000),
    CONSTRAINT stock_movement_available_not_negative CHECK (available_after >= 0),
    -- RN09: every adjustment says why.
    CONSTRAINT stock_movement_reason_present CHECK (reason ~ '\S' AND char_length(reason) <= 200)
);

-- The history of one product, newest first.
CREATE INDEX stock_movement_of_product ON stock_movement (product_id, position);
CREATE INDEX stock_movement_by_position ON stock_movement (position);

-- The history is never rewritten, and a product with one stays. The errors
-- carry a constraint name, as those of the CHECK rules do.
CREATE FUNCTION refuse_change()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION '% on % is not allowed', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation', CONSTRAINT = TG_TABLE_NAME || '_protected';
END
$$;

CREATE TRIGGER stock_movement_not_changed
    BEFORE UPDATE OR DELETE ON stock_movement FOR EACH ROW
    EXECUTE FUNCTION refuse_change();

CREATE TRIGGER stock_movement_not_truncated
    BEFORE TRUNCATE ON stock_movement
    EXECUTE FUNCTION refuse_change();

-- RN17: no movement before the masterdata service knows that the product is in
-- use, and that is never undone.
CREATE FUNCTION require_registered_use()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (SELECT FROM stock_item WHERE product_id = NEW.product_id AND use_registered_at IS NOT NULL) THEN
        RAISE EXCEPTION 'the use of the product is not registered'
            USING ERRCODE = 'restrict_violation', CONSTRAINT = 'stock_movement_only_in_use';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER stock_movement_only_in_use
    BEFORE INSERT ON stock_movement FOR EACH ROW
    EXECUTE FUNCTION require_registered_use();

CREATE TRIGGER stock_item_use_not_undone
    BEFORE UPDATE ON stock_item FOR EACH ROW
    WHEN (OLD.use_registered_at IS NOT NULL AND NEW.use_registered_at IS DISTINCT FROM OLD.use_registered_at)
    EXECUTE FUNCTION refuse_change();
