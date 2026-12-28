-- The way of a paid order to the customer (RF15). The statuses and their order are
-- already in V1; here come the tracking code and the news for the stock.

ALTER TABLE customer_order
    -- Of the carrier, when there is one.
    ADD COLUMN tracking_code text,
    ADD CONSTRAINT customer_order_tracking_code_valid CHECK (tracking_code ~ '^[A-Za-z0-9-]{1,40}$'),
    ADD CONSTRAINT customer_order_tracking_code_shipped
        CHECK (tracking_code IS NULL OR status IN ('SHIPPED', 'DELIVERED'));

-- It comes with the shipping, and stays as it came.
CREATE TRIGGER customer_order_tracking_code_once
    BEFORE UPDATE ON customer_order FOR EACH ROW
    WHEN (OLD.tracking_code IS DISTINCT FROM NEW.tracking_code
        AND (OLD.status, NEW.status) IS DISTINCT FROM ('PICKING', 'SHIPPED'))
    EXECUTE FUNCTION refuse_change();

ALTER TABLE outbox_event
    DROP CONSTRAINT outbox_event_type_valid,
    ADD CONSTRAINT outbox_event_type_valid
        CHECK (type IN ('order.created', 'payment.requested', 'order.shipped', 'order.cancelled'));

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
    ELSIF NEW.status = 'SHIPPED' THEN
        news := 'order.shipped';
        state := order_news(NEW);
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

CREATE CONSTRAINT TRIGGER customer_order_shipped_announced
    AFTER UPDATE ON customer_order DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    WHEN (NEW.status = 'SHIPPED' AND OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION announce_order();
