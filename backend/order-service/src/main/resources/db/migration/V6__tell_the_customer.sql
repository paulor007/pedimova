-- The news for the customer of an order (RF24, ADR 0028): paid, shipped, delivered
-- and cancelled.
--
-- Until here an event had no personal data. These four carry the name and the e-mail
-- of the customer, because the service that writes to them has no other way to know:
-- it does not read this database nor ask this service. Nothing else of the customer
-- goes, nor the words of whoever cancelled the order.

ALTER TABLE outbox_event
    DROP CONSTRAINT outbox_event_type_valid,
    ADD CONSTRAINT outbox_event_type_valid
        CHECK (type IN ('order.created', 'payment.requested', 'order.paid', 'order.shipped', 'order.delivered',
                        'order.cancelled'));

-- What an e-mail to the customer says. The fields that an order does not have come
-- with null.
CREATE FUNCTION customer_news(told customer_order)
    RETURNS jsonb
    LANGUAGE sql
    IMMUTABLE
RETURN jsonb_build_object(
    'customer', jsonb_build_object('name', told.customer_name, 'email', told.customer_email),
    'totalCents', told.total_cents,
    'trackingCode', told.tracking_code,
    'cancellationReason', told.cancellation_reason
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
    ELSIF NEW.status = 'CANCELLED' THEN
        news := 'order.cancelled';
        -- Whether there is money to give back.
        state := order_news(NEW) || customer_news(NEW)
            || jsonb_build_object('paid', OLD.status IN ('PAID', 'PICKING'));
    ELSE
        news := CASE NEW.status
            WHEN 'PAID' THEN 'order.paid'
            WHEN 'SHIPPED' THEN 'order.shipped'
            WHEN 'DELIVERED' THEN 'order.delivered'
        END;
        state := order_news(NEW) || customer_news(NEW);
    END IF;
    INSERT INTO outbox_event (type, order_state, trace_parent)
    VALUES (news, state, nullif(current_setting('pedimova.trace_parent', true), ''));
    RETURN NULL;
END
$$;

-- What happened before this migration is not told: an e-mail about it would come out
-- of time.
CREATE CONSTRAINT TRIGGER customer_order_told_to_the_customer
    AFTER UPDATE ON customer_order DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    WHEN (NEW.status IN ('PAID', 'DELIVERED') AND OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION announce_order();
