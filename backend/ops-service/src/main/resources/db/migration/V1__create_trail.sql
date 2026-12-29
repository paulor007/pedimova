-- The events of the platform, each one once (RF27). What could tell who the customer is
-- was left out before it got here (EventContent).
CREATE TABLE event (
    -- The id of the event, the same in every service.
    id           uuid        NOT NULL,
    type         text        NOT NULL,
    -- The number people use; an event about a product has none.
    order_number bigint,
    occurred_at  timestamptz NOT NULL,
    -- What Jaeger knows the whole request by.
    trace_id     text,
    -- As text, and not jsonb, it keeps the order of its fields.
    content      json        NOT NULL,
    recorded_at  timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT event_pk PRIMARY KEY (id),
    CONSTRAINT event_type_valid CHECK (type IN (
        'PRODUCT_CREATED', 'PRODUCT_UPDATED', 'PRODUCT_DELETED',
        'ORDER_CREATED', 'ORDER_PAID', 'ORDER_SHIPPED', 'ORDER_DELIVERED', 'ORDER_CANCELLED',
        'STOCK_RESERVED', 'STOCK_REJECTED',
        'PAYMENT_REQUESTED', 'PAYMENT_APPROVED', 'PAYMENT_DECLINED', 'PAYMENT_EXPIRED',
        'REFUND_COMPLETED')),
    CONSTRAINT event_trace_id_valid CHECK (trace_id ~ '^[0-9a-f]{32}$')
);

CREATE INDEX event_occurred_at_ix ON event (occurred_at DESC, id);

CREATE INDEX event_order_number_ix ON event (order_number, occurred_at DESC);

-- How each event stands in each service it goes to. What a service says may come before
-- the event itself, so nothing here points at the table above.
CREATE TABLE delivery (
    event_id    uuid        NOT NULL,
    -- The queue the service reads, as in inventory.orders.
    queue       text        NOT NULL,
    status      text        NOT NULL,
    -- Only of a service that counts them.
    attempts    integer,
    next_try_at timestamptz,
    -- Why the last attempt failed, as a code: never the text of an error, which may
    -- have the address of a customer.
    reason      text,
    updated_at  timestamptz NOT NULL,
    -- Who sent the message back or discarded it (RF28).
    decided_by  text,
    decided_at  timestamptz,

    CONSTRAINT delivery_pk PRIMARY KEY (event_id, queue),
    CONSTRAINT delivery_status_valid
        CHECK (status IN ('WAITING', 'RETRYING', 'PROCESSED', 'DEAD', 'DISCARDED')),
    CONSTRAINT delivery_attempts_positive CHECK (attempts > 0),
    CONSTRAINT delivery_next_try_of_a_retry CHECK (next_try_at IS NULL OR status = 'RETRYING'),
    CONSTRAINT delivery_reason_valid CHECK (reason ~ '^[A-Za-z0-9_]{1,100}$'),
    CONSTRAINT delivery_decision_complete CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
    CONSTRAINT delivery_discarded_by_someone CHECK (status <> 'DISCARDED' OR decided_by IS NOT NULL)
);

-- For the filter by situation: nearly every delivery is processed, and those are found
-- by the date of the event.
CREATE INDEX delivery_unsettled_ix ON delivery (status, event_id) WHERE status <> 'PROCESSED';

CREATE FUNCTION refuse_change()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'this row of % is not changed', TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation', CONSTRAINT = TG_TABLE_NAME || '_protected';
END
$$;

-- What happened, happened.
CREATE TRIGGER event_not_rewritten
    BEFORE UPDATE OR DELETE ON event FOR EACH ROW
    EXECUTE FUNCTION refuse_change();

CREATE TRIGGER delivery_not_deleted
    BEFORE DELETE ON delivery FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
