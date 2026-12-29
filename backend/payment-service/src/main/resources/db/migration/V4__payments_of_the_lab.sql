-- The payments of the orders created in a session of the lab (RN27, ADR 0035). The code of
-- the session comes with the order and says two things: with whose circuit breaker the
-- provider is called (RN28), and for whom the provider simulates a fault.
ALTER TABLE payment
    ADD COLUMN lab_session text,
    ADD CONSTRAINT payment_lab_session_valid CHECK (lab_session ~ '^lab-[a-z2-7]{16}$');

CREATE INDEX payment_by_lab_session ON payment (lab_session, created_at) WHERE lab_session IS NOT NULL;

-- It travels at the side of the trace, and not inside the event.
ALTER TABLE outbox_event
    ADD COLUMN lab_session text;

-- A payment never enters a session later, nor leaves it.
DROP TRIGGER payment_not_rewritten ON payment;
CREATE TRIGGER payment_not_rewritten
    BEFORE UPDATE ON payment FOR EACH ROW
    WHEN ((OLD.id, OLD.order_id, OLD.order_number, OLD.method, OLD.amount_cents, OLD.created_at, OLD.lab_session)
        IS DISTINCT FROM
          (NEW.id, NEW.order_id, NEW.order_number, NEW.method, NEW.amount_cents, NEW.created_at, NEW.lab_session))
    EXECUTE FUNCTION refuse_change();

CREATE OR REPLACE FUNCTION announce_payment()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO outbox_event (type, payment_state, trace_parent, lab_session)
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
        nullif(current_setting('pedimova.trace_parent', true), ''),
        NEW.lab_session
    );
    RETURN NULL;
END
$$;
