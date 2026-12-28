-- Each e-mail to the customer of an order, sent or still being tried (RF25). The
-- address and the name stay out: they come in the event, and the order has them.
CREATE TABLE notification (
    -- The event that told the news.
    id           uuid        NOT NULL,
    order_id     uuid        NOT NULL,
    -- The number people use, copied from the order.
    order_number bigint      NOT NULL,
    kind         text        NOT NULL,
    status       text        NOT NULL,
    attempts     integer     NOT NULL,
    -- When the next attempt is due; the message waits for it in RabbitMQ.
    next_try_at  timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT notification_pk PRIMARY KEY (id),
    -- An order gets each e-mail once (RN14).
    CONSTRAINT notification_once UNIQUE (order_id, kind),
    CONSTRAINT notification_kind_valid
        CHECK (kind IN ('ORDER_PAID', 'ORDER_SHIPPED', 'ORDER_DELIVERED', 'ORDER_CANCELLED')),
    -- FAILED: every attempt failed, and the message is in the dead letter queue (RN18).
    CONSTRAINT notification_status_valid CHECK (status IN ('RETRYING', 'SENT', 'FAILED')),
    CONSTRAINT notification_attempts_positive CHECK (attempts > 0),
    CONSTRAINT notification_next_try_agrees CHECK ((status = 'RETRYING') = (next_try_at IS NOT NULL))
);

CREATE INDEX notification_order_number_ix ON notification (order_number);

CREATE FUNCTION refuse_change()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'this row of % is not changed', TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation', CONSTRAINT = TG_TABLE_NAME || '_protected';
END
$$;

-- What was sent was sent, and no attempt is forgotten.
CREATE TRIGGER notification_not_rewritten
    BEFORE UPDATE ON notification FOR EACH ROW
    WHEN (OLD.status = 'SENT' OR NEW.attempts < OLD.attempts
        OR (OLD.id, OLD.order_id, OLD.order_number, OLD.kind, OLD.created_at)
            IS DISTINCT FROM (NEW.id, NEW.order_id, NEW.order_number, NEW.kind, NEW.created_at))
    EXECUTE FUNCTION refuse_change();

CREATE TRIGGER notification_not_deleted
    BEFORE DELETE ON notification FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
