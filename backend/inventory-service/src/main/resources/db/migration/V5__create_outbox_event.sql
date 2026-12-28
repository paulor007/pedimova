-- The answers of the stock to the orders, for the order service (RNF04). As in the
-- masterdata service, each one is written in the transaction of what it tells, and
-- goes to RabbitMQ afterwards.
CREATE TABLE outbox_event (
    -- The id of the event. Whoever receives it twice knows by this id.
    id           uuid        DEFAULT uuidv7(),
    -- The order they were written in.
    position     bigint      GENERATED ALWAYS AS IDENTITY,
    type         text        NOT NULL,
    reservation  jsonb       NOT NULL,
    -- The trace the change belongs to, in the format of W3C Trace Context, for the
    -- event to follow it; empty when there is none.
    trace_parent text,
    occurred_at  timestamptz NOT NULL DEFAULT now(),
    -- When RabbitMQ confirmed that it keeps the event; empty while it waits.
    published_at timestamptz,

    CONSTRAINT outbox_event_pk PRIMARY KEY (id),
    CONSTRAINT outbox_event_type_valid CHECK (type IN ('stock.reserved', 'stock.rejected'))
);

CREATE INDEX outbox_event_waiting ON outbox_event (position) WHERE published_at IS NULL;

-- An order that was cancelled before it came waits for no answer, and neither
-- does the one that gives its units back.
CREATE FUNCTION announce_reservation()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO outbox_event (type, reservation, trace_parent)
    VALUES (
        CASE NEW.status WHEN 'ACTIVE' THEN 'stock.reserved' ELSE 'stock.rejected' END,
        jsonb_build_object('orderId', NEW.order_id, 'orderNumber', NEW.order_number),
        nullif(current_setting('pedimova.trace_parent', true), '')
    );
    RETURN NULL;
END
$$;

CREATE TRIGGER stock_reservation_announced
    AFTER INSERT ON stock_reservation FOR EACH ROW
    WHEN (NEW.status IN ('ACTIVE', 'REJECTED'))
    EXECUTE FUNCTION announce_reservation();
