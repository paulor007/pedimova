-- What the provider keeps. It stands for a company outside Pedimova, so none of
-- this is in the database of the payment service (ADR 0025).

-- A card a person typed, exchanged for a word that stands for it. The number is
-- not here, nor anywhere else: only what the test card does, and its last digits.
CREATE TABLE card_token (
    token       text        NOT NULL,
    last_digits text        NOT NULL,
    -- What a charge with this card gets: a refusal, or nothing when it is paid.
    refusal     text,
    -- The only charge that may use it.
    used_by     uuid,
    created_at  timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT card_token_pk PRIMARY KEY (token),
    CONSTRAINT card_token_used_once UNIQUE (used_by),
    CONSTRAINT card_token_last_digits_valid CHECK (last_digits ~ '^[0-9]{4}$'),
    CONSTRAINT card_token_refusal_valid CHECK (refusal IN ('INSUFFICIENT_LIMIT', 'REFUSED_BY_ISSUER'))
);

CREATE TABLE charge (
    -- Chosen by who charges: the same reference is always the same charge.
    reference        uuid        NOT NULL,
    status           text        NOT NULL,
    -- Empty for a reference cancelled before any charge was made with it.
    id               text,
    method           text,
    amount_cents     bigint,
    pix_code         text,
    expires_at       timestamptz,
    card_last_digits text,
    refusal          text,
    -- Of the payment or of the refusal, given once.
    transaction_id   text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT charge_pk PRIMARY KEY (reference),
    CONSTRAINT charge_id_unique UNIQUE (id),
    CONSTRAINT charge_transaction_unique UNIQUE (transaction_id),
    CONSTRAINT charge_status_valid CHECK (status IN ('PENDING', 'PAID', 'DECLINED', 'CANCELLED', 'REFUNDED')),
    CONSTRAINT charge_method_valid CHECK (method IN ('PIX', 'CARD')),
    CONSTRAINT charge_whole CHECK (
        (id IS NOT NULL AND method IS NOT NULL AND amount_cents IS NOT NULL)
        OR (id IS NULL AND method IS NULL AND amount_cents IS NULL AND status = 'CANCELLED')
    ),
    CONSTRAINT charge_amount_not_negative CHECK (amount_cents >= 0),
    CONSTRAINT charge_pix_with_code
        CHECK ((method IS NOT DISTINCT FROM 'PIX') = (pix_code IS NOT NULL AND expires_at IS NOT NULL)),
    CONSTRAINT charge_paid_with_transaction CHECK (status NOT IN ('PAID', 'REFUNDED') OR transaction_id IS NOT NULL),
    CONSTRAINT charge_declined_with_refusal CHECK ((status = 'DECLINED') = (refusal IS NOT NULL))
);

-- The confirmations on their way to who charges (webhook). One stays here until
-- it is received, and is sent again until then.
CREATE TABLE confirmation (
    id             uuid        NOT NULL DEFAULT uuidv7(),
    reference      uuid        NOT NULL,
    transaction_id text        NOT NULL,
    result         text        NOT NULL,
    occurred_at    timestamptz NOT NULL DEFAULT now(),
    tries          integer     NOT NULL DEFAULT 0,
    -- Empty once it was received, or given up on.
    next_try_at    timestamptz DEFAULT now(),
    received_at    timestamptz,

    CONSTRAINT confirmation_pk PRIMARY KEY (id),
    CONSTRAINT confirmation_charge_fk FOREIGN KEY (reference) REFERENCES charge (reference),
    CONSTRAINT confirmation_result_valid CHECK (result IN ('APPROVED', 'DECLINED'))
);

CREATE INDEX confirmation_waiting ON confirmation (next_try_at) WHERE next_try_at IS NOT NULL;
