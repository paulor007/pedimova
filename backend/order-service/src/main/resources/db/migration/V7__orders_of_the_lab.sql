-- The orders created in a session of the lab (RN27, ADR 0035). The code of the session
-- follows the order from the start to the end: it says for whom the faults of the lab are
-- simulated, and marks the order for everyone. The key of the session never comes here.
ALTER TABLE customer_order
    ADD COLUMN lab_session text,
    ADD CONSTRAINT customer_order_lab_session_valid CHECK (lab_session ~ '^lab-[a-z2-7]{16}$');

CREATE INDEX customer_order_by_lab_session ON customer_order (lab_session, created_at) WHERE lab_session IS NOT NULL;

-- It travels at the side of the trace, and not inside the event.
ALTER TABLE outbox_event
    ADD COLUMN lab_session text;

-- An order never enters a session later, nor leaves it.
DROP TRIGGER customer_order_not_rewritten ON customer_order;
CREATE TRIGGER customer_order_not_rewritten
    BEFORE UPDATE ON customer_order FOR EACH ROW
    WHEN ((OLD.id, OLD.number, OLD.customer_id, OLD.customer_name, OLD.customer_email, OLD.payment_method,
           OLD.item_count, OLD.total_cents, OLD.idempotency_key, OLD.created_by, OLD.created_at, OLD.lab_session)
        IS DISTINCT FROM
          (NEW.id, NEW.number, NEW.customer_id, NEW.customer_name, NEW.customer_email, NEW.payment_method,
           NEW.item_count, NEW.total_cents, NEW.idempotency_key, NEW.created_by, NEW.created_at, NEW.lab_session))
    EXECUTE FUNCTION refuse_change();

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
    INSERT INTO outbox_event (type, order_state, trace_parent, lab_session)
    VALUES (news, state, nullif(current_setting('pedimova.trace_parent', true), ''), NEW.lab_session);
    RETURN NULL;
END
$$;
