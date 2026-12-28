-- The news of the orders, for the other services (RNF04). As in the masterdata
-- service, each one is written in the transaction of the change it tells, and goes
-- to RabbitMQ afterwards.
CREATE TABLE outbox_event (
    -- The id of the event. Whoever receives it twice knows by this id.
    id           uuid        DEFAULT uuidv7(),
    -- The order they were written in: a cancellation comes after the creation.
    position     bigint      GENERATED ALWAYS AS IDENTITY,
    type         text        NOT NULL,
    -- What the others need of the order. No personal data goes here.
    order_state  jsonb       NOT NULL,
    -- The trace the change belongs to, in the format of W3C Trace Context, for the
    -- event to follow it; empty when there is none.
    trace_parent text,
    occurred_at  timestamptz NOT NULL DEFAULT now(),
    -- When RabbitMQ confirmed that it keeps the event; empty while it waits.
    published_at timestamptz,

    CONSTRAINT outbox_event_pk PRIMARY KEY (id),
    CONSTRAINT outbox_event_type_valid CHECK (type IN ('order.created', 'order.cancelled'))
);

CREATE INDEX outbox_event_waiting ON outbox_event (position) WHERE published_at IS NULL;

-- What the other services know of an order. The items never change, so they are
-- the same in every event of it.
CREATE FUNCTION order_news(told customer_order)
    RETURNS jsonb
    LANGUAGE sql
    STABLE
RETURN jsonb_build_object(
    'id', told.id,
    'number', told.number,
    'items', (
        SELECT jsonb_agg(jsonb_build_object('productId', product_id, 'quantity', quantity) ORDER BY line)
        FROM order_item
        WHERE order_id = told.id
    )
);

CREATE FUNCTION announce_order()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO outbox_event (type, order_state, trace_parent)
    VALUES (
        CASE TG_OP WHEN 'INSERT' THEN 'order.created' ELSE 'order.cancelled' END,
        order_news(NEW),
        nullif(current_setting('pedimova.trace_parent', true), '')
    );
    RETURN NULL;
END
$$;

-- In the commit, when the items of a new order are already written.
CREATE CONSTRAINT TRIGGER customer_order_created_announced
    AFTER INSERT ON customer_order DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    EXECUTE FUNCTION announce_order();
CREATE CONSTRAINT TRIGGER customer_order_cancelled_announced
    AFTER UPDATE ON customer_order DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    WHEN (NEW.status = 'CANCELLED' AND OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION announce_order();

-- The orders that were already waiting for the stock are news to it now.
INSERT INTO outbox_event (type, order_state)
SELECT 'order.created', order_news(customer_order)
FROM customer_order
WHERE status = 'PENDING'
ORDER BY number;

-- A change may wait for another one of the same order: its moment is that of the
-- write, and not of the start of the transaction.
ALTER TABLE order_history ALTER COLUMN occurred_at SET DEFAULT clock_timestamp();
