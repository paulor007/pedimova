-- The payments (ADR 0026): an order asks for its charge when the stock holds its
-- units, and keeps what came back of it.

ALTER TABLE customer_order
    -- What the payment provider gave for the card of the customer; the number of the
    -- card never comes here. It waits for the charge and then goes away.
    ADD COLUMN card_token     text,
    -- The money went back: when, how much, and whether it had come after the end of
    -- the order (RN22).
    ADD COLUMN refunded_at    timestamptz,
    ADD COLUMN refunded_cents bigint,
    ADD COLUMN refund_late    boolean,

    ADD CONSTRAINT customer_order_card_token_waits CHECK (
        card_token IS NULL OR (payment_method = 'CARD' AND status = 'PENDING' AND card_token ~ '\S')),
    ADD CONSTRAINT customer_order_refund_whole CHECK (
        num_nulls(refunded_at, refunded_cents, refund_late) IN (0, 3)),
    -- Only of a cancelled order, and always all of it.
    ADD CONSTRAINT customer_order_refund_valid CHECK (
        refunded_at IS NULL OR (status = 'CANCELLED' AND refunded_cents = total_cents));

-- The money goes back once (RN25).
CREATE TRIGGER customer_order_refunded_once
    BEFORE UPDATE ON customer_order FOR EACH ROW
    WHEN (OLD.refunded_at IS NOT NULL AND (OLD.refunded_at, OLD.refunded_cents, OLD.refund_late)
        IS DISTINCT FROM (NEW.refunded_at, NEW.refunded_cents, NEW.refund_late))
    EXECUTE FUNCTION refuse_change();

ALTER TABLE outbox_event
    DROP CONSTRAINT outbox_event_type_valid,
    ADD CONSTRAINT outbox_event_type_valid
        CHECK (type IN ('order.created', 'payment.requested', 'order.cancelled'));

-- What the payments need to charge an order, and nothing of the customer.
CREATE FUNCTION payment_request(told customer_order, card_token text)
    RETURNS jsonb
    LANGUAGE sql
    IMMUTABLE
RETURN jsonb_build_object(
    'id', told.id,
    'number', told.number,
    'totalCents', told.total_cents,
    'paymentMethod', told.payment_method,
    'cardToken', card_token
);

CREATE OR REPLACE FUNCTION announce_order()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE
    news  text;
    state jsonb;
BEGIN
    IF TG_OP = 'INSERT' THEN
        news := 'order.created';
        state := order_news(NEW);
    ELSIF NEW.status = 'AWAITING_PAYMENT' THEN
        news := 'payment.requested';
        state := payment_request(NEW, OLD.card_token);
    ELSE
        news := 'order.cancelled';
        -- Whether there is money to give back.
        state := order_news(NEW) || jsonb_build_object('paid', OLD.status IN ('PAID', 'PICKING'));
    END IF;
    INSERT INTO outbox_event (type, order_state, trace_parent)
    VALUES (news, state, nullif(current_setting('pedimova.trace_parent', true), ''));
    RETURN NULL;
END
$$;

-- An order by card from before the payments has no token, and nobody can charge it:
-- it waits for a person to cancel it.
CREATE CONSTRAINT TRIGGER customer_order_payment_requested
    AFTER UPDATE ON customer_order DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    WHEN (NEW.status = 'AWAITING_PAYMENT' AND OLD.status IS DISTINCT FROM NEW.status
        AND (NEW.payment_method = 'PIX' OR OLD.card_token IS NOT NULL))
    EXECUTE FUNCTION announce_order();

-- The orders that were already waiting for a payment ask for it now.
INSERT INTO outbox_event (type, order_state)
SELECT 'payment.requested', payment_request(customer_order, NULL)
FROM customer_order
WHERE status = 'AWAITING_PAYMENT' AND payment_method = 'PIX'
ORDER BY number;
