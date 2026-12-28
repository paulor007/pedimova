-- The payments: one for each order that got to be charged (RN19). The provider is
-- outside Pedimova, and what is left to do with it is kept here too, so that no
-- charge, cancellation or refund is lost when it does not answer (ADR 0025).
CREATE TABLE payment (
    -- Drawn at random: people know a payment by its first six letters.
    id                 uuid        NOT NULL,

    -- Copied from the event of the order, which is in another database.
    order_id           uuid        NOT NULL,
    order_number       bigint      NOT NULL,
    method             text        NOT NULL,
    amount_cents       bigint      NOT NULL,

    status             text        NOT NULL,
    decline_reason     text,

    -- What the provider exchanged the card for. It pays for one charge only, and
    -- leaves as soon as that charge has an answer. No number ever comes here.
    card_token         text,

    -- The charge, as the provider made it.
    charge_id          text,
    pix_code           text,
    expires_at         timestamptz,
    card_last_digits   text,

    -- The cancellation of the order, once it is known, and whether the order was
    -- already paid then: a payment that came after it is a late one (RN22).
    order_cancelled_at timestamptz,
    order_was_paid     boolean     NOT NULL DEFAULT false,

    refunded_at        timestamptz,
    refund_late        boolean,

    -- What is left to do at the provider, and when; both empty when nothing is.
    step               text,
    next_try_at        timestamptz,
    tries              integer     NOT NULL DEFAULT 0,
    -- A call is being made, and no other one is until then. If the service stops
    -- halfway, the time passes and the call is made again.
    busy_until         timestamptz,

    -- The trace of the request that started it all, for the calls that come later.
    trace_parent       text        DEFAULT nullif(current_setting('pedimova.trace_parent', true), ''),
    created_at         timestamptz NOT NULL,
    updated_at         timestamptz NOT NULL,

    CONSTRAINT payment_pk PRIMARY KEY (id),
    CONSTRAINT payment_order_unique UNIQUE (order_id),
    CONSTRAINT payment_order_number_unique UNIQUE (order_number),
    CONSTRAINT payment_method_valid CHECK (method IN ('PIX', 'CARD')),
    CONSTRAINT payment_amount_not_negative CHECK (amount_cents >= 0),
    CONSTRAINT payment_status_valid CHECK (status IN ('AWAITING_PROVIDER', 'AWAITING_PAYMENT', 'APPROVED', 'DECLINED',
                                                      'EXPIRED', 'CANCELLED', 'REFUNDED')),
    -- A card is answered at once: it never waits for a payment.
    CONSTRAINT payment_only_pix_waits CHECK (method = 'PIX' OR status NOT IN ('AWAITING_PAYMENT', 'EXPIRED')),
    CONSTRAINT payment_decline_reason_valid CHECK (decline_reason IN ('REFUSED', 'PROVIDER_UNAVAILABLE')),
    CONSTRAINT payment_declined_with_reason CHECK (status <> 'DECLINED' OR decline_reason IS NOT NULL),
    CONSTRAINT payment_charged_with_charge
        CHECK (status NOT IN ('AWAITING_PAYMENT', 'APPROVED', 'EXPIRED', 'REFUNDED') OR charge_id IS NOT NULL),
    CONSTRAINT payment_pix_whole CHECK ((pix_code IS NULL) = (expires_at IS NULL)),
    CONSTRAINT payment_card_token_in_use
        CHECK (card_token IS NULL OR (method = 'CARD' AND status = 'AWAITING_PROVIDER')),
    CONSTRAINT payment_card_last_digits_valid CHECK (card_last_digits ~ '^[0-9]{4}$'),
    CONSTRAINT payment_refund_whole CHECK (
        (status = 'REFUNDED') = (refunded_at IS NOT NULL) AND (refunded_at IS NULL) = (refund_late IS NULL)
    ),
    CONSTRAINT payment_step_valid CHECK (step IN ('CHARGE', 'CLOSE', 'REFUND')),
    CONSTRAINT payment_step_with_time CHECK ((step IS NULL) = (next_try_at IS NULL)),
    CONSTRAINT payment_updated_after_created CHECK (updated_at >= created_at)
);

-- The list comes newest first or by amount (T12).
CREATE INDEX payment_by_creation ON payment (created_at, id);
CREATE INDEX payment_by_amount ON payment (amount_cents, id);
CREATE INDEX payment_to_do ON payment (next_try_at) WHERE step IS NOT NULL;

-- Each time the provider was asked for the charge (T13).
CREATE TABLE payment_attempt (
    payment_id       uuid        NOT NULL,
    line             integer     NOT NULL,
    attempted_at     timestamptz NOT NULL,
    outcome          text        NOT NULL,
    -- Empty when no answer came.
    response_time_ms integer,

    CONSTRAINT payment_attempt_pk PRIMARY KEY (payment_id, line),
    CONSTRAINT payment_attempt_payment_fk FOREIGN KEY (payment_id) REFERENCES payment (id),
    CONSTRAINT payment_attempt_outcome_valid
        CHECK (outcome IN ('CREATED', 'APPROVED', 'DECLINED', 'TIMED_OUT', 'FAILED', 'NOT_SENT')),
    CONSTRAINT payment_attempt_time_when_answered
        CHECK ((outcome IN ('TIMED_OUT', 'NOT_SENT')) = (response_time_ms IS NULL)),
    CONSTRAINT payment_attempt_time_not_negative CHECK (response_time_ms >= 0)
);

-- Each confirmation of the provider, the repeated ones too (RN13, T13).
CREATE TABLE payment_confirmation (
    payment_id     uuid        NOT NULL,
    line           integer     NOT NULL,
    received_at    timestamptz NOT NULL,
    transaction_id text        NOT NULL,
    result         text        NOT NULL,
    outcome        text        NOT NULL,

    CONSTRAINT payment_confirmation_pk PRIMARY KEY (payment_id, line),
    CONSTRAINT payment_confirmation_payment_fk FOREIGN KEY (payment_id) REFERENCES payment (id),
    CONSTRAINT payment_confirmation_result_valid CHECK (result IN ('APPROVED', 'DECLINED')),
    CONSTRAINT payment_confirmation_outcome_valid
        CHECK (outcome IN ('PROCESSED', 'DUPLICATE_IGNORED', 'LATE_REFUNDED'))
);

-- Whoever writes it, the same transaction counts once (RN13).
CREATE UNIQUE INDEX payment_confirmation_counts_once ON payment_confirmation (payment_id, transaction_id)
    WHERE outcome <> 'DUPLICATE_IGNORED';

-- The orders cancelled before their payment was asked for: most of them never
-- will be, and the request that comes late finds the mark (RN25).
CREATE TABLE cancelled_order (
    order_id     uuid        NOT NULL,
    cancelled_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT cancelled_order_pk PRIMARY KEY (order_id)
);

-- What is written stays written, as in the other services.
CREATE FUNCTION refuse_change()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION '% on % is not allowed', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation', CONSTRAINT = TG_TABLE_NAME || '_protected';
END
$$;

CREATE TRIGGER payment_attempt_not_changed
    BEFORE UPDATE OR DELETE ON payment_attempt FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER payment_attempt_not_truncated
    BEFORE TRUNCATE ON payment_attempt
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER payment_confirmation_not_changed
    BEFORE UPDATE OR DELETE ON payment_confirmation FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER payment_confirmation_not_truncated
    BEFORE TRUNCATE ON payment_confirmation
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER payment_not_deleted
    BEFORE DELETE ON payment FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER payment_not_truncated
    BEFORE TRUNCATE ON payment
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER payment_not_rewritten
    BEFORE UPDATE ON payment FOR EACH ROW
    WHEN ((OLD.id, OLD.order_id, OLD.order_number, OLD.method, OLD.amount_cents, OLD.created_at)
        IS DISTINCT FROM
          (NEW.id, NEW.order_id, NEW.order_number, NEW.method, NEW.amount_cents, NEW.created_at))
    EXECUTE FUNCTION refuse_change();

-- From where to where a payment goes, whoever writes it. Money received always
-- ends approved or refunded, and a refund is the end of it: there is one at most
-- (RN25).
CREATE FUNCTION check_payment_status()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF (TG_OP = 'INSERT' AND NEW.status IN ('AWAITING_PROVIDER', 'CANCELLED'))
        OR (TG_OP = 'UPDATE' AND (OLD.status, NEW.status) IN (
            ('AWAITING_PROVIDER', 'AWAITING_PAYMENT'), ('AWAITING_PROVIDER', 'APPROVED'),
            ('AWAITING_PROVIDER', 'DECLINED'), ('AWAITING_PROVIDER', 'CANCELLED'),
            ('AWAITING_PAYMENT', 'APPROVED'), ('AWAITING_PAYMENT', 'DECLINED'),
            ('AWAITING_PAYMENT', 'EXPIRED'), ('AWAITING_PAYMENT', 'CANCELLED'),
            ('APPROVED', 'REFUNDED'), ('EXPIRED', 'REFUNDED'), ('CANCELLED', 'REFUNDED')))
        -- Paid by a call whose answer was lost, and found out afterwards.
        OR (TG_OP = 'UPDATE' AND OLD.status = 'DECLINED' AND OLD.decline_reason = 'PROVIDER_UNAVAILABLE'
            AND NEW.status = 'REFUNDED')
    THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'a payment does not go to % from here', NEW.status
        USING ERRCODE = 'restrict_violation', CONSTRAINT = 'payment_transition_valid';
END
$$;

CREATE TRIGGER payment_starts_waiting
    BEFORE INSERT ON payment FOR EACH ROW
    EXECUTE FUNCTION check_payment_status();
CREATE TRIGGER payment_transition_valid
    BEFORE UPDATE ON payment FOR EACH ROW
    WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION check_payment_status();
