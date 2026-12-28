-- What the stock answered to each order: one row per order, from the first news
-- of it (ADR 0023). All the units of an order are held together or none is (RN07).
CREATE TABLE stock_reservation (
    -- The order belongs to the order service, which is another database: no
    -- foreign key. One row for each order, whatever its news and their number.
    order_id     uuid        NOT NULL,
    -- For the movements and for people, such as 1042 (RN05).
    order_number bigint      NOT NULL,
    -- ACTIVE holds units; RELEASED held them once; REJECTED never did, because
    -- some product was short. CANCELLED_FIRST is the mark of a cancellation that
    -- came before the order: nothing is held for it later (RN25).
    status       text        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT stock_reservation_pk PRIMARY KEY (order_id),
    CONSTRAINT stock_reservation_status_valid
        CHECK (status IN ('ACTIVE', 'RELEASED', 'REJECTED', 'CANCELLED_FIRST'))
);

-- The units an order holds, or held, of each product.
CREATE TABLE stock_reservation_item (
    order_id   uuid    NOT NULL,
    product_id uuid    NOT NULL,
    quantity   integer NOT NULL,

    CONSTRAINT stock_reservation_item_pk PRIMARY KEY (order_id, product_id),
    CONSTRAINT stock_reservation_item_reservation_fk
        FOREIGN KEY (order_id) REFERENCES stock_reservation (order_id),
    CONSTRAINT stock_reservation_item_product_fk
        FOREIGN KEY (product_id) REFERENCES stock_item (product_id),
    CONSTRAINT stock_reservation_item_quantity_in_range CHECK (quantity BETWEEN 1 AND 1000000)
);

CREATE INDEX stock_reservation_item_of_product ON stock_reservation_item (product_id);

-- What an order holds stays written, and is given back once (RN25).
CREATE TRIGGER stock_reservation_not_rewritten
    BEFORE UPDATE ON stock_reservation FOR EACH ROW
    WHEN ((OLD.status, NEW.status) IS DISTINCT FROM ('ACTIVE', 'RELEASED')
        OR (OLD.order_id, OLD.order_number, OLD.created_at)
            IS DISTINCT FROM (NEW.order_id, NEW.order_number, NEW.created_at))
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER stock_reservation_not_deleted
    BEFORE DELETE ON stock_reservation FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER stock_reservation_not_truncated
    BEFORE TRUNCATE ON stock_reservation
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER stock_reservation_item_not_changed
    BEFORE UPDATE OR DELETE ON stock_reservation_item FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER stock_reservation_item_not_truncated
    BEFORE TRUNCATE ON stock_reservation_item
    EXECUTE FUNCTION refuse_change();

-- In the commit, with everything written: the units a product has promised are
-- those of its active reservations, no more and no less. Whoever changes them
-- holds the row of the product, so the sum does not move meanwhile.
CREATE FUNCTION check_reserved_units()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE
    products uuid[];
BEGIN
    IF TG_TABLE_NAME = 'stock_reservation' THEN
        products := ARRAY(SELECT product_id FROM stock_reservation_item WHERE order_id = NEW.order_id);
        IF (NEW.status IN ('ACTIVE', 'RELEASED')) IS DISTINCT FROM (cardinality(products) > 0) THEN
            RAISE EXCEPTION 'the reservation and its items do not agree'
                USING ERRCODE = 'restrict_violation', CONSTRAINT = 'stock_reservation_whole';
        END IF;
    ELSE
        products := ARRAY[NEW.product_id];
    END IF;

    IF EXISTS (
        SELECT FROM stock_item item
        WHERE item.product_id = ANY (products)
            AND item.reserved IS DISTINCT FROM (
                SELECT coalesce(sum(held.quantity), 0)
                FROM stock_reservation_item held
                JOIN stock_reservation reservation ON reservation.order_id = held.order_id
                WHERE held.product_id = item.product_id AND reservation.status = 'ACTIVE'))
    THEN
        RAISE EXCEPTION 'the reserved units are not those of the active reservations'
            USING ERRCODE = 'restrict_violation', CONSTRAINT = 'stock_item_reserved_adds_up';
    END IF;
    RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER stock_reservation_adds_up
    AFTER INSERT OR UPDATE ON stock_reservation DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    EXECUTE FUNCTION check_reserved_units();
CREATE CONSTRAINT TRIGGER stock_reservation_item_adds_up
    AFTER INSERT ON stock_reservation_item DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    EXECUTE FUNCTION check_reserved_units();
CREATE CONSTRAINT TRIGGER stock_item_reserved_adds_up
    AFTER UPDATE ON stock_item DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    WHEN (OLD.reserved IS DISTINCT FROM NEW.reserved)
    EXECUTE FUNCTION check_reserved_units();

-- The movements that come from an order (RF11): it is the order that says why,
-- in the place of the reason and of the person of an adjustment.
ALTER TABLE stock_movement
    ALTER COLUMN adjustment_type DROP NOT NULL,
    ALTER COLUMN direction DROP NOT NULL,
    ALTER COLUMN reason DROP NOT NULL,
    ALTER COLUMN account_id DROP NOT NULL,
    ALTER COLUMN account_name DROP NOT NULL,
    ALTER COLUMN idempotency_key DROP NOT NULL,
    ADD COLUMN order_id uuid,
    ADD COLUMN order_number bigint,
    DROP CONSTRAINT stock_movement_kind_valid,
    ADD CONSTRAINT stock_movement_kind_valid CHECK (kind IN ('ADJUSTMENT', 'RESERVATION', 'RELEASE')),
    ADD CONSTRAINT stock_movement_origin_valid CHECK (
        (kind = 'ADJUSTMENT'
            AND num_nulls(adjustment_type, direction, reason, account_id, account_name, idempotency_key) = 0
            AND num_nonnulls(order_id, order_number) = 0)
        OR (kind <> 'ADJUSTMENT'
            AND num_nonnulls(adjustment_type, direction, reason, account_id, account_name, idempotency_key) = 0
            AND num_nulls(order_id, order_number) = 0)
    ),
    ADD CONSTRAINT stock_movement_reservation_fk
        FOREIGN KEY (order_id, product_id) REFERENCES stock_reservation_item (order_id, product_id),
    -- An order moves each product once in each way (RN14, RN25).
    ADD CONSTRAINT stock_movement_once_per_order UNIQUE (order_id, product_id, kind);
