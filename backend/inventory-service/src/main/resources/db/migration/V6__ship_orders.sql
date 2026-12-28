-- The units of an order leave the warehouse when it is shipped (RN08). Until then they
-- were promised to it, and still there.

-- DEDUCTED held units, and they left with the order: as with RELEASED, the reservation
-- ends once (RN25), and in one of the two ways.
ALTER TABLE stock_reservation
    DROP CONSTRAINT stock_reservation_status_valid,
    ADD CONSTRAINT stock_reservation_status_valid
        CHECK (status IN ('ACTIVE', 'RELEASED', 'DEDUCTED', 'REJECTED', 'CANCELLED_FIRST'));

DROP TRIGGER stock_reservation_not_rewritten ON stock_reservation;
CREATE TRIGGER stock_reservation_not_rewritten
    BEFORE UPDATE ON stock_reservation FOR EACH ROW
    WHEN ((OLD.status, NEW.status) NOT IN (('ACTIVE', 'RELEASED'), ('ACTIVE', 'DEDUCTED'))
        OR (OLD.order_id, OLD.order_number, OLD.created_at)
            IS DISTINCT FROM (NEW.order_id, NEW.order_number, NEW.created_at))
    EXECUTE FUNCTION refuse_change();

-- As in V4, with one more status that has items.
CREATE OR REPLACE FUNCTION check_reserved_units()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE
    products uuid[];
BEGIN
    IF TG_TABLE_NAME = 'stock_reservation' THEN
        products := ARRAY(SELECT product_id FROM stock_reservation_item WHERE order_id = NEW.order_id);
        IF (NEW.status IN ('ACTIVE', 'RELEASED', 'DEDUCTED')) IS DISTINCT FROM (cardinality(products) > 0) THEN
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

-- The line of what left with an order (RF10, RF11).
ALTER TABLE stock_movement
    DROP CONSTRAINT stock_movement_kind_valid,
    ADD CONSTRAINT stock_movement_kind_valid
        CHECK (kind IN ('ADJUSTMENT', 'RESERVATION', 'RELEASE', 'DEDUCTION'));
