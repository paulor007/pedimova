-- The events each consumer has already taken in (RN14). The row is written in
-- the transaction of what the event changes: RabbitMQ may deliver an event
-- again, and its effect still happens once.
CREATE TABLE processed_event (
    -- Who took it in: another consumer of the same event has a row of its own.
    consumer     text        NOT NULL,
    event_id     uuid        NOT NULL,
    processed_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT processed_event_pk PRIMARY KEY (consumer, event_id)
);
