-- The orders (RF12). "order" is a word of SQL, so the table says whose it is.
CREATE TABLE customer_order (
    id                  uuid        NOT NULL,
    -- The number people use, such as 1042 (RN05). PostgreSQL gives it when the
    -- row is written; a write undone at the last moment leaves its number out.
    number              bigint      GENERATED ALWAYS AS IDENTITY (START WITH 1001),

    -- Copied from the masterdata service, which is another database: no foreign
    -- key. What changes there later does not change an order.
    customer_id         uuid        NOT NULL,
    customer_name       text        NOT NULL,
    -- For the messages to the customer; no route shows it.
    customer_email      text        NOT NULL,

    payment_method      text        NOT NULL,
    status              text        NOT NULL DEFAULT 'PENDING',
    cancellation_reason text,

    -- Sums of the items, which never change; checked against them in the commit.
    item_count          integer     NOT NULL,
    total_cents         bigint      NOT NULL,

    -- Made by the client for each order, and the same when it asks again (RN12),
    -- with the subject of the access token that asked.
    idempotency_key     uuid        NOT NULL,
    created_by          text        NOT NULL,

    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    -- Two changes of the same order: the first one wins (RN23).
    version             bigint      NOT NULL DEFAULT 0,

    CONSTRAINT customer_order_pk PRIMARY KEY (id),
    CONSTRAINT customer_order_number_unique UNIQUE (number),
    CONSTRAINT customer_order_idempotency_key_unique UNIQUE (idempotency_key),
    CONSTRAINT customer_order_customer_present CHECK (customer_name ~ '\S' AND customer_email ~ '\S'),
    CONSTRAINT customer_order_payment_method_valid CHECK (payment_method IN ('PIX', 'CARD')),
    CONSTRAINT customer_order_status_valid CHECK (status IN ('PENDING', 'AWAITING_PAYMENT', 'PAID', 'PICKING',
                                                             'SHIPPED', 'DELIVERED', 'CANCELLED')),
    CONSTRAINT customer_order_cancellation_reason_valid
        CHECK (cancellation_reason IN ('INSUFFICIENT_STOCK', 'PAYMENT_DECLINED', 'PAYMENT_EXPIRED',
                                       'PROVIDER_UNAVAILABLE', 'USER_REQUEST')),
    -- A cancelled order says why, and no other order does.
    CONSTRAINT customer_order_cancelled_with_reason
        CHECK ((status = 'CANCELLED') = (cancellation_reason IS NOT NULL)),
    CONSTRAINT customer_order_item_count_positive CHECK (item_count > 0),
    CONSTRAINT customer_order_total_not_negative CHECK (total_cents >= 0),
    CONSTRAINT customer_order_updated_after_created CHECK (updated_at >= created_at)
);

-- The list comes newest first, by total, or with the orders of one customer.
CREATE INDEX customer_order_by_creation ON customer_order (created_at, number);
CREATE INDEX customer_order_by_total ON customer_order (total_cents, number);
CREATE INDEX customer_order_of_customer ON customer_order (customer_id, created_at);

-- The products of an order, with the SKU, the name and the price they had when
-- it was created (RN03). Rows are written with the order and never changed.
CREATE TABLE order_item (
    order_id         uuid    NOT NULL,
    -- The place in the order, as the person put them.
    line             integer NOT NULL,
    product_id       uuid    NOT NULL,
    sku              text    NOT NULL,
    product_name     text    NOT NULL,
    quantity         integer NOT NULL,
    unit_price_cents bigint  NOT NULL,

    CONSTRAINT order_item_pk PRIMARY KEY (order_id, line),
    CONSTRAINT order_item_order_fk FOREIGN KEY (order_id) REFERENCES customer_order (id),
    -- The same product twice would be one item with the sum.
    CONSTRAINT order_item_product_once UNIQUE (order_id, product_id),
    CONSTRAINT order_item_line_not_negative CHECK (line >= 0),
    CONSTRAINT order_item_quantity_in_range CHECK (quantity BETWEEN 1 AND 1000000),
    CONSTRAINT order_item_price_not_negative CHECK (unit_price_cents >= 0)
);

-- Every status an order went through: when, by whom and why (RN16).
CREATE TABLE order_history (
    position        bigint      GENERATED ALWAYS AS IDENTITY,
    order_id        uuid        NOT NULL,
    status          text        NOT NULL,
    occurred_at     timestamptz NOT NULL DEFAULT now(),
    -- A person, with the name and the profile of that moment, or a part of the
    -- platform.
    account_id      text,
    account_name    text,
    account_profile text,
    area            text,
    -- What the person wrote.
    note            text,

    CONSTRAINT order_history_pk PRIMARY KEY (position),
    CONSTRAINT order_history_order_fk FOREIGN KEY (order_id) REFERENCES customer_order (id),
    -- No status comes back in the flow, so each one happens once in an order.
    CONSTRAINT order_history_status_once UNIQUE (order_id, status),
    CONSTRAINT order_history_actor_valid CHECK (
        (area IS NULL AND account_id IS NOT NULL AND account_name IS NOT NULL AND account_profile IS NOT NULL
            AND account_profile IN ('ADMIN', 'ATTENDANT', 'STOCK_CLERK', 'FINANCE'))
        OR (area IS NOT NULL AND area IN ('ORDERS', 'INVENTORY', 'PAYMENTS')
            AND account_id IS NULL AND account_name IS NULL AND account_profile IS NULL)
    ),
    CONSTRAINT order_history_note_present CHECK (note ~ '\S' AND char_length(note) <= 200)
);

-- What is written stays written. The errors carry a constraint name, as those of
-- the CHECK rules do.
CREATE FUNCTION refuse_change()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION '% on % is not allowed', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation', CONSTRAINT = TG_TABLE_NAME || '_protected';
END
$$;

CREATE TRIGGER order_item_not_changed
    BEFORE UPDATE OR DELETE ON order_item FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER order_item_not_truncated
    BEFORE TRUNCATE ON order_item
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER order_history_not_changed
    BEFORE UPDATE OR DELETE ON order_history FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER order_history_not_truncated
    BEFORE TRUNCATE ON order_history
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER customer_order_not_deleted
    BEFORE DELETE ON customer_order FOR EACH ROW
    EXECUTE FUNCTION refuse_change();
CREATE TRIGGER customer_order_not_truncated
    BEFORE TRUNCATE ON customer_order
    EXECUTE FUNCTION refuse_change();

-- Of an order, only its status changes, and what goes with it.
CREATE TRIGGER customer_order_not_rewritten
    BEFORE UPDATE ON customer_order FOR EACH ROW
    WHEN ((OLD.id, OLD.number, OLD.customer_id, OLD.customer_name, OLD.customer_email, OLD.payment_method,
           OLD.item_count, OLD.total_cents, OLD.idempotency_key, OLD.created_by, OLD.created_at)
        IS DISTINCT FROM
          (NEW.id, NEW.number, NEW.customer_id, NEW.customer_name, NEW.customer_email, NEW.payment_method,
           NEW.item_count, NEW.total_cents, NEW.idempotency_key, NEW.created_by, NEW.created_at))
    EXECUTE FUNCTION refuse_change();

-- The flow of the functional specification, section 4 (RN16): an order starts
-- pending and goes only from one status to the next, whoever writes it.
CREATE FUNCTION check_order_status()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF (TG_OP = 'INSERT' AND NEW.status = 'PENDING')
        OR (TG_OP = 'UPDATE' AND (OLD.status, NEW.status) IN (
            ('PENDING', 'AWAITING_PAYMENT'), ('PENDING', 'CANCELLED'),
            ('AWAITING_PAYMENT', 'PAID'), ('AWAITING_PAYMENT', 'CANCELLED'),
            ('PAID', 'PICKING'), ('PAID', 'CANCELLED'),
            ('PICKING', 'SHIPPED'), ('PICKING', 'CANCELLED'),
            ('SHIPPED', 'DELIVERED')))
    THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'an order does not go to % from here', NEW.status
        USING ERRCODE = 'restrict_violation', CONSTRAINT = 'customer_order_transition_valid';
END
$$;

CREATE TRIGGER customer_order_starts_pending
    BEFORE INSERT ON customer_order FOR EACH ROW
    EXECUTE FUNCTION check_order_status();
CREATE TRIGGER customer_order_transition_valid
    BEFORE UPDATE ON customer_order FOR EACH ROW
    WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION check_order_status();

-- In the commit, with everything of the order already written: it has items, its
-- sums are theirs (RN04), and its status is the last of its history (RN16).
CREATE FUNCTION check_order_whole()
    RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE
    whole customer_order;
    units bigint;
    total numeric;
BEGIN
    IF TG_TABLE_NAME = 'customer_order' THEN
        SELECT * INTO whole FROM customer_order WHERE id = NEW.id;
    ELSE
        SELECT * INTO whole FROM customer_order WHERE id = NEW.order_id;
    END IF;

    SELECT sum(quantity), sum(quantity::numeric * unit_price_cents) INTO units, total
        FROM order_item WHERE order_id = whole.id;
    IF units IS DISTINCT FROM whole.item_count::bigint OR total IS DISTINCT FROM whole.total_cents::numeric THEN
        RAISE EXCEPTION 'the order and its items do not add up'
            USING ERRCODE = 'restrict_violation', CONSTRAINT = 'customer_order_adds_up';
    END IF;

    IF whole.status IS DISTINCT FROM
        (SELECT status FROM order_history WHERE order_id = whole.id ORDER BY position DESC LIMIT 1)
    THEN
        RAISE EXCEPTION 'the status of the order is not the last of its history'
            USING ERRCODE = 'restrict_violation', CONSTRAINT = 'customer_order_history_complete';
    END IF;
    RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER customer_order_whole
    AFTER INSERT OR UPDATE ON customer_order DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    EXECUTE FUNCTION check_order_whole();
CREATE CONSTRAINT TRIGGER order_item_of_a_whole_order
    AFTER INSERT ON order_item DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    EXECUTE FUNCTION check_order_whole();
CREATE CONSTRAINT TRIGGER order_history_of_a_whole_order
    AFTER INSERT ON order_history DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
    EXECUTE FUNCTION check_order_whole();
