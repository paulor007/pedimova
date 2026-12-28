-- The news of the payments, for the orders (RNF04). As in the other services,
-- each one is written in the transaction of the change it tells, and goes to
-- RabbitMQ afterwards.
CREATE TABLE outbox_event (
    -- The id of the event. Whoever receives it twice knows by this id.
    id            uuid        DEFAULT uuidv7(),
    position      bigint      GENERATED ALWAYS AS IDENTITY,
    type          text        NOT NULL,
    -- What the others need of the payment. No code to pay and no card go here.
    payment_state jsonb       NOT NULL,
    -- The trace the change belongs to, in the format of W3C Trace Context.
    trace_parent  text,
    occurred_at   timestamptz NOT NULL DEFAULT now(),
    -- When RabbitMQ confirmed that it keeps the event; empty while it waits.
    published_at  timestamptz,

    CONSTRAINT outbox_event_pk PRIMARY KEY (id),
    CONSTRAINT outbox_event_type_valid
        CHECK (type IN ('payment.approved', 'payment.declined', 'payment.expired', 'refund.completed'))
);

CREATE INDEX outbox_event_waiting ON outbox_event (position) WHERE published_at IS NULL;

CREATE FUNCTION announce_payment()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO outbox_event (type, payment_state, trace_parent)
    VALUES (
        CASE NEW.status
            WHEN 'APPROVED' THEN 'payment.approved'
            WHEN 'DECLINED' THEN 'payment.declined'
            WHEN 'EXPIRED' THEN 'payment.expired'
            WHEN 'REFUNDED' THEN 'refund.completed'
        END,
        jsonb_build_object(
            'id', NEW.id,
            'orderId', NEW.order_id,
            'orderNumber', NEW.order_number,
            'amountCents', NEW.amount_cents,
            -- Only in payment.declined and in refund.completed.
            'declineReason', CASE NEW.status WHEN 'DECLINED' THEN NEW.decline_reason END,
            'late', NEW.refund_late
        ),
        nullif(current_setting('pedimova.trace_parent', true), '')
    );
    RETURN NULL;
END
$$;

-- A payment cancelled is no news: it was the order that said so.
CREATE TRIGGER payment_announced
    AFTER UPDATE ON payment FOR EACH ROW
    WHEN (OLD.status IS DISTINCT FROM NEW.status
        AND NEW.status IN ('APPROVED', 'DECLINED', 'EXPIRED', 'REFUNDED'))
    EXECUTE FUNCTION announce_payment();
